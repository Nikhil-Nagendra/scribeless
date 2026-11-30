// Voice engine. It owns the speech-to-text and text-to-speech workers.
import type { SttModelId, SttResponse, TtsResponse } from './types';

export type Progress = { loaded: number; total: number };

export class SttClient {
  private worker: Worker;
  private nextId = 1;
  private pending = new Map<number, { resolve: (t: { text: string; ms: number }) => void; reject: (e: Error) => void }>();
  private queue: Promise<unknown> = Promise.resolve();
  model: SttModelId | null = null;
  device: 'webgpu' | 'wasm' | null = null;
  onProgress: ((p: Progress) => void) | null = null;
  private loadWaiter: { resolve: () => void; reject: (e: Error) => void } | null = null;

  constructor() {
    this.worker = new Worker(new URL('./stt.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e: MessageEvent<SttResponse>) => {
      const m = e.data;
      if (m.type === 'progress') this.onProgress?.(m);
      else if (m.type === 'ready') {
        this.model = m.model;
        this.device = m.device;
        this.loadWaiter?.resolve();
        this.loadWaiter = null;
      } else if (m.type === 'result') {
        this.pending.get(m.id)?.resolve({ text: m.text, ms: m.ms });
        this.pending.delete(m.id);
      } else if (m.type === 'error') {
        const err = new Error(m.message);
        if (m.id !== undefined) {
          this.pending.get(m.id)?.reject(err);
          this.pending.delete(m.id);
        } else {
          this.loadWaiter?.reject(err);
          this.loadWaiter = null;
        }
      }
    };
  }

  load(model: SttModelId, preferGpu: boolean): Promise<void> {
    return new Promise((resolve, reject) => {
      this.loadWaiter = { resolve, reject };
      this.worker.postMessage({ type: 'load', model, preferGpu });
    });
  }

  /** Transcribe one take. Calls run one at a time, in order. */
  transcribe(audio: Float32Array): Promise<{ text: string; ms: number }> {
    const run = () =>
      new Promise<{ text: string; ms: number }>((resolve, reject) => {
        if (!this.model) return reject(new Error('Speech model is not loaded'));
        const id = this.nextId++;
        this.pending.set(id, { resolve, reject });
        this.worker.postMessage({ type: 'transcribe', id, audio, model: this.model }, [audio.buffer]);
      });
    const job = this.queue.then(run, run);
    this.queue = job.catch(() => undefined);
    return job;
  }
}

/** Speaker. Uses Kokoro when it is ready. Uses the system voice before that, or if Kokoro fails. */
export class Speaker {
  private worker: Worker | null = null;
  private ctx: AudioContext | null = null;
  private nextId = 1;
  private currentId = 0;
  private playHead = 0;
  private sources: AudioBufferSourceNode[] = [];
  private doneWaiters = new Map<number, () => void>();
  kokoroReady = false;
  engine: 'kokoro' | 'system' = 'kokoro';
  voice = 'af_heart';
  rate = 1;
  onProgress: ((p: Progress) => void) | null = null;
  onSpeaking: ((on: boolean) => void) | null = null;
  private loadWaiter: { resolve: () => void; reject: (e: Error) => void } | null = null;
  private lastChunkEnd = new Map<number, number>();
  private currentText = '';

  loadKokoro(preferGpu: boolean): Promise<void> {
    if (this.kokoroReady) return Promise.resolve();
    if (!this.worker) {
      this.worker = new Worker(new URL('./tts.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<TtsResponse>) => this.onMessage(e.data);
    }
    return new Promise((resolve, reject) => {
      this.loadWaiter = { resolve, reject };
      this.worker!.postMessage({ type: 'load', preferGpu });
    });
  }

  private onMessage(m: TtsResponse) {
    if (m.type === 'progress') this.onProgress?.(m);
    else if (m.type === 'ready') {
      this.kokoroReady = true;
      this.loadWaiter?.resolve();
      this.loadWaiter = null;
    } else if (m.type === 'chunk') {
      if (m.id !== this.currentId) return;
      this.schedule(m.id, m.audio, m.sampleRate);
    } else if (m.type === 'done') {
      if (m.id !== this.currentId) return;
      const end = this.lastChunkEnd.get(m.id) ?? 0;
      const wait = Math.max(0, (end - (this.ctx?.currentTime ?? 0)) * 1000);
      setTimeout(() => this.finish(m.id), wait);
    } else if (m.type === 'error') {
      if (m.id === undefined) {
        this.loadWaiter?.reject(new Error(m.message));
        this.loadWaiter = null;
      } else if (m.id === this.currentId) {
        // Kokoro failed on this text. Say it with the system voice so the student still hears it.
        this.systemSay(m.id, this.currentText);
      }
    }
  }

  private audio(): AudioContext {
    if (!this.ctx) this.ctx = new AudioContext();
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  private schedule(id: number, pcm: Float32Array, rate: number) {
    const ctx = this.audio();
    const buf = ctx.createBuffer(1, pcm.length, rate);
    buf.copyToChannel(new Float32Array(pcm), 0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    const at = Math.max(ctx.currentTime + 0.02, this.playHead);
    src.start(at);
    this.playHead = at + buf.duration + 0.08;
    this.lastChunkEnd.set(id, this.playHead);
    this.sources.push(src);
    src.onended = () => {
      this.sources = this.sources.filter((s) => s !== src);
    };
  }

  private finish(id: number) {
    if (id !== this.currentId) return;
    this.onSpeaking?.(false);
    this.doneWaiters.get(id)?.();
    this.doneWaiters.delete(id);
  }

  /** Stop all speech now. */
  stop() {
    const old = this.currentId;
    this.currentId = 0;
    this.worker?.postMessage({ type: 'cancel' });
    for (const s of this.sources) {
      try {
        s.stop();
      } catch {
        /* already stopped */
      }
    }
    this.sources = [];
    this.playHead = 0;
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    this.doneWaiters.get(old)?.();
    this.doneWaiters.delete(old);
    this.onSpeaking?.(false);
  }

  /** Speak text. It stops any speech that is playing. Resolves when speech ends or stops. */
  say(text: string): Promise<void> {
    this.stop();
    const clean = text.trim();
    if (!clean) return Promise.resolve();
    const id = this.nextId++;
    this.currentId = id;
    this.currentText = clean;
    this.onSpeaking?.(true);
    const done = new Promise<void>((resolve) => this.doneWaiters.set(id, resolve));
    if (this.engine === 'kokoro' && this.kokoroReady && this.worker) {
      this.audio();
      this.worker.postMessage({ type: 'speak', id, text: clean, voice: this.voice, speed: this.rate });
    } else {
      this.systemSay(id, clean);
    }
    return done;
  }

  private systemSay(id: number, text: string) {
    if (!('speechSynthesis' in window)) {
      this.finish(id);
      return;
    }
    const u = new SpeechSynthesisUtterance(text);
    u.rate = this.rate;
    u.lang = 'en-GB';
    u.onend = () => this.finish(id);
    u.onerror = () => this.finish(id);
    window.speechSynthesis.speak(u);
  }
}

/** Short tones. They tell the student when the microphone starts and stops. */
export class Earcons {
  private ctx: AudioContext | null = null;
  private tone(freqs: number[], dur = 0.09) {
    if (!this.ctx) this.ctx = new AudioContext();
    const ctx = this.ctx;
    if (ctx.state === 'suspended') void ctx.resume();
    let t = ctx.currentTime + 0.01;
    for (const f of freqs) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      o.type = 'sine';
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.25, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + dur + 0.02);
      t += dur + 0.03;
    }
  }
  start() {
    this.tone([660, 990]);
  }
  stop() {
    this.tone([990, 660]);
  }
  /** Lower two-tone sound: the app listens for a command, not an answer. */
  command() {
    this.tone([440, 440], 0.07);
  }
  error() {
    this.tone([300, 220], 0.15);
  }
  saved() {
    this.tone([880], 0.06);
  }
}
