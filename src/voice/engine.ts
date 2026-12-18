// Voice engine. It owns the speech-to-text and text-to-speech workers.
import { isConformer, isParakeet, type MmsResponse, type SttModelId, type SttResponse, type TtsResponse } from './types';
import type { Lang } from '../lib/i18n';
import { DEFAULT_SARVAM_SPEAKER, packChunks, sarvamSpeak, type SarvamSpeaker } from './sarvam';
import { KOKORO_DEFAULT_VOICE, KOKORO_INDIAN_VOICE, type TtsEngine } from './engines';
import { piperVoiceForLang, type PiperVoiceId } from './piper-voices';
import { spellNumbers } from '../lib/numwords';
import { localizeLatin } from '../lib/latin';
import { PAUSE, pauseAfter, splitSpeech, splitText, splitTimed } from './tts-text';


export type Progress = { loaded: number; total: number };

type SttKind = 'whisper' | 'parakeet' | 'conformer';
const sttKind = (id: SttModelId): SttKind => (isParakeet(id) ? 'parakeet' : isConformer(id) ? 'conformer' : 'whisper');

export class SttClient {
  private worker: Worker;
  private kind: SttKind = 'whisper';
  private nextId = 1;
  private pending = new Map<number, { resolve: (t: { text: string; ms: number; unclear?: boolean; alt?: string }) => void; reject: (e: Error) => void }>();
  private queue: Promise<unknown> = Promise.resolve();
  model: SttModelId | null = null;
  device: 'webgpu' | 'wasm' | null = null;
  onProgress: ((p: Progress) => void) | null = null;
  private loadWaiter: { resolve: () => void; reject: (e: Error) => void } | null = null;

  constructor() {
    this.worker = this.spawn('whisper');
  }

  /** Whisper, Parakeet and IndicConformer use three workers with the same messages. Only one runs at a time. */
  private spawn(kind: SttKind): Worker {
    this.kind = kind;
    const worker =
      kind === 'parakeet'
        ? new Worker(new URL('./parakeet.worker.ts', import.meta.url), { type: 'module' })
        : kind === 'conformer'
          ? new Worker(new URL('./conformer.worker.ts', import.meta.url), { type: 'module' })
          : new Worker(new URL('./stt.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<SttResponse>) => {
      const m = e.data;
      if (m.type === 'progress') this.onProgress?.(m);
      else if (m.type === 'ready') {
        this.model = m.model;
        this.device = m.device;
        this.loadWaiter?.resolve();
        this.loadWaiter = null;
      } else if (m.type === 'result') {
        this.pending.get(m.id)?.resolve({ text: m.text, ms: m.ms, unclear: m.warnings?.includes('unclear-part'), alt: m.alt });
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
    return worker;
  }

  private loading: { key: string; p: Promise<void> } | null = null;

  /** Load a model. Calls with the same model share one load (preload on page open, then Start). */
  load(model: SttModelId, preferGpu: boolean): Promise<void> {
    const key = `${model}|${preferGpu}`;
    if (this.loading?.key === key) return this.loading.p;
    const run = () =>
      new Promise<void>((resolve, reject) => {
        this.loadWaiter = { resolve, reject };
        // Change worker when the model kind changes. This frees the memory of the old model.
        if (sttKind(model) !== this.kind) {
          this.worker.terminate();
          for (const p of this.pending.values()) p.reject(new Error('Speech model changed'));
          this.pending.clear();
          this.model = null;
          this.worker = this.spawn(sttKind(model));
        }
        this.worker.postMessage({ type: 'load', model, preferGpu });
      });
    // One load at a time in the worker.
    const prev = this.loading?.p.catch(() => undefined) ?? Promise.resolve();
    const p = prev.then(run);
    this.loading = { key, p };
    p.catch(() => {
      if (this.loading?.p === p) this.loading = null;
    });
    return p;
  }

  /**
   * Transcribe one take. Calls run one at a time, in order. A call whose signal aborts before its
   * turn is skipped, so an out-of-date early take never delays the real one.
   */
  transcribe(audio: Float32Array, lang = 'en', prompt?: string, signal?: AbortSignal): Promise<{ text: string; ms: number; unclear?: boolean; alt?: string }> {
    const run = () =>
      new Promise<{ text: string; ms: number; unclear?: boolean; alt?: string }>((resolve, reject) => {
        if (signal?.aborted) return reject(new DOMException('Aborted', 'AbortError'));
        if (!this.model) return reject(new Error('Speech model is not loaded'));
        const id = this.nextId++;
        this.pending.set(id, { resolve, reject });
        this.worker.postMessage({ type: 'transcribe', id, audio, lang, prompt }, [audio.buffer]);
      });
    const job = this.queue.then(run, run);
    this.queue = job.catch(() => undefined);
    return job;
  }
}

export type Segment = { text: string; indic: boolean };

const INDIC = /[\u0900-\u097F\u0B80-\u0BFF\u0C00-\u0C7F\u0C80-\u0CFF]/;

/** Split text into runs of Indian script and runs of Latin script and digits. Pure; tested. */
export function splitScripts(text: string): Segment[] {
  const out: Segment[] = [];
  for (const tok of text.split(/(\s+)/)) {
    if (!tok) continue;
    const ws = /^\s+$/.test(tok);
    const indic = INDIC.test(tok);
    const last = out[out.length - 1];
    if (last && (ws || last.indic === indic)) last.text += tok;
    else out.push({ text: tok, indic });
  }
  return out.map((s) => ({ ...s, text: s.text.trim() })).filter((s) => /[\p{L}\p{N}]/u.test(s.text));
}

/** True when the device has a voice for this language (for example Lekha for Hindi on a Mac). */
export function hasSystemVoice(lang: Lang): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
  const code = BCP[lang];
  return window.speechSynthesis.getVoices().some((v) => v.lang.replace('_', '-') === code);
}

const BCP: Record<Lang, string> = { en: 'en-IN', hi: 'hi-IN', kn: 'kn-IN', ta: 'ta-IN', te: 'te-IN' };

/**
 * Speaker. English: Kokoro (open-source) or the system voice (can be Indian English).
 * Indian languages: MMS-TTS (open-source, in the browser), the system voice, or Sarvam (cloud, opt-in).
 * Mixed text is split by script, so English words and digits in a Hindi sentence are still spoken.
 */
// The browser gives no gender for its voices, so use known names. The app always speaks with a female voice,
// so the student hears one voice from start to end (the default Kokoro voice is female too).
const FEMALE = /female|tara|veena|isha|lekha|soumya|vani|geeta|heera|neerja|kalpana|swara|sapna|pallavi|shruti|samantha|karen|moira|tessa|fiona|victoria|serena|zira|aria|jenny|google (हिन्दी|हिंदी)|google uk english female|google us english/i;
const MALE = /\bmale\b|aman|rishi|ravi|hemant|prabhat|madhur|gagan|valluvar|mohan|daniel|alex|fred|tom|aaron|arthur|oliver|david|mark|guy|ryan/i;

/** Pick a female voice for the language. A female voice for another English accent wins over a male Indian one. */
export function pickVoice<V extends { name: string; lang: string; localService?: boolean }>(voices: V[], lang: Lang): V | undefined {
  const code = BCP[lang];
  const score = (v: V) => {
    const l = v.lang.replace('_', '-');
    let n = l === code ? 4 : l.startsWith(lang) ? 2 : 0;
    if (n === 0) return null;
    if (FEMALE.test(v.name) && !/\bmale\b/i.test(v.name.replace(/female/i, ''))) n += 10;
    else if (MALE.test(v.name)) n -= 10;
    return n;
  };
  let best: V | undefined;
  let bestScore = -Infinity;
  for (const v of voices) {
    const sc = score(v);
    if (sc !== null && sc > bestScore) {
      best = v;
      bestScore = sc;
    }
  }
  return best;
}

interface PiperState {
  worker: Worker | null;
  ready: boolean;
  waiter: { resolve: () => void; reject: (e: Error) => void } | null;
  loading: Promise<void> | null;
}

export class Speaker {
  private worker: Worker | null = null;
  private mms: Worker | null = null;
  private ctx: AudioContext | null = null;
  private nextId = 1;
  private currentId = 0;
  private token = 0;
  private playHead = 0;
  private sources: AudioBufferSourceNode[] = [];
  private doneWaiters = new Map<number, () => void>();
  private mmsWaiters = new Map<number, { resolve: (a: { audio: Float32Array; sampleRate: number }) => void; reject: (e: Error) => void }>();
  private mmsLoad: { resolve: () => void; reject: (e: Error) => void } | null = null;
  private mmsReady = new Set<Lang>();
  kokoroReady = false;
  /** Kokoro voice files that are loaded and tested. */
  private kokoroVoices = new Set<string>();
  private preferGpu = true;
  engine: TtsEngine = 'kokoro';
  indicEngine: 'auto' | 'mms' | 'piper' | 'system' = 'auto';
  /** Sarvam speaks every language. The local voices are the backup. */
  sarvam = false;
  sarvamKey = '';
  sarvamSpeaker: SarvamSpeaker = DEFAULT_SARVAM_SPEAKER;
  lang: Lang = 'en';
  voice = 'af_heart';
  rate = 1;
  onProgress: ((p: Progress) => void) | null = null;
  onSpeaking: ((on: boolean) => void) | null = null;
  private loadWaiter: { resolve: () => void; reject: (e: Error) => void } | null = null;
  /** One Piper worker for each voice. A worker holds one model. */
  private pipers = new Map<PiperVoiceId, PiperState>();
  /** Called when a voice worker fails on a sentence. Keyed by the sentence id. */
  private failWaiters = new Map<number, () => void>();
  private lastChunkEnd = new Map<number, number>();
  private speaking = false;

  get busy() {
    return this.speaking;
  }

  private kokoroLoading: Promise<void> | null = null;
  private kokoroByVoice = new Map<string, Promise<void>>();

  /** Load Kokoro and one voice file. Loads run one after the other, because the worker has one load slot. */
  loadKokoro(preferGpu: boolean, voice: string = KOKORO_DEFAULT_VOICE): Promise<void> {
    this.preferGpu = preferGpu;
    if (this.kokoroVoices.has(voice)) return Promise.resolve();
    const have = this.kokoroByVoice.get(voice);
    if (have) return have;
    const prev = this.kokoroLoading?.catch(() => undefined) ?? Promise.resolve();
    const p = prev.then(() => (this.kokoroVoices.has(voice) ? undefined : this.startKokoro(preferGpu, voice)));
    this.kokoroByVoice.set(voice, p);
    this.kokoroLoading = p;
    p.catch(() => {
      this.kokoroByVoice.delete(voice);
      if (this.kokoroLoading === p) this.kokoroLoading = null;
    });
    return p;
  }

  private startKokoro(preferGpu: boolean, voice: string): Promise<void> {
    if (!this.worker) {
      this.worker = new Worker(new URL('./tts.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<TtsResponse>) => this.onMessage(e.data, 'kokoro');
    }
    return new Promise((resolve, reject) => {
      this.loadWaiter = {
        resolve: () => {
          this.kokoroVoices.add(voice);
          resolve();
        },
        reject,
      };
      this.worker!.postMessage({ type: 'load', preferGpu, voice });
    });
  }

  /** Load a Piper voice. It downloads the first time and loads from the saved copy later. */
  loadPiper(voice: PiperVoiceId = 'en-in'): Promise<void> {
    let st = this.pipers.get(voice);
    if (!st) {
      st = { worker: null, ready: false, waiter: null, loading: null };
      this.pipers.set(voice, st);
    }
    if (st.ready) return Promise.resolve();
    if (st.loading) return st.loading;
    const state = st;
    if (!state.worker) {
      state.worker = new Worker(new URL('./piper.worker.ts', import.meta.url), { type: 'module' });
      state.worker.onmessage = (e: MessageEvent<TtsResponse>) => this.onMessage(e.data, 'piper', voice);
    }
    const p = new Promise<void>((resolve, reject) => {
      state.waiter = { resolve, reject };
      state.worker!.postMessage({ type: 'load', preferGpu: false, voice });
    });
    state.loading = p;
    p.catch(() => (state.loading = null));
    return p;
  }

  /** Load the open-source voice for an Indian language. */
  private mmsLoading = new Map<Lang, Promise<void>>();

  loadMms(lang: Lang): Promise<void> {
    if (lang === 'en' || this.mmsReady.has(lang)) return Promise.resolve();
    const have = this.mmsLoading.get(lang);
    if (have) return have;
    const p = this.startMms(lang);
    this.mmsLoading.set(lang, p);
    p.catch(() => this.mmsLoading.delete(lang));
    return p;
  }

  private startMms(lang: Lang): Promise<void> {
    if (!this.mms) {
      this.mms = new Worker(new URL('./mms.worker.ts', import.meta.url), { type: 'module' });
      this.mms.onmessage = (e: MessageEvent<MmsResponse>) => {
        const m = e.data;
        if (m.type === 'progress') this.onProgress?.(m);
        else if (m.type === 'ready') {
          this.mmsReady.add(m.lang);
          this.mmsLoad?.resolve();
          this.mmsLoad = null;
        } else if (m.type === 'audio') {
          this.mmsWaiters.get(m.id)?.resolve(m);
          this.mmsWaiters.delete(m.id);
        } else if (m.type === 'error') {
          const err = new Error(m.message);
          if (m.id === undefined) {
            this.mmsLoad?.reject(err);
            this.mmsLoad = null;
          } else {
            this.mmsWaiters.get(m.id)?.reject(err);
            this.mmsWaiters.delete(m.id);
          }
        }
      };
    }
    return new Promise((resolve, reject) => {
      this.mmsLoad = { resolve, reject };
      this.mms!.postMessage({ type: 'load', lang });
    });
  }

  private onMessage(m: TtsResponse, from: 'kokoro' | 'piper', voice: PiperVoiceId = 'en-in') {
    const st = from === 'piper' ? this.pipers.get(voice) : undefined;
    if (m.type === 'progress') this.onProgress?.(m);
    else if (m.type === 'ready') {
      if (st) {
        st.ready = true;
        st.waiter?.resolve();
        st.waiter = null;
      } else {
        this.kokoroReady = true;
        this.loadWaiter?.resolve();
        this.loadWaiter = null;
      }
    } else if (m.type === 'chunk') {
      if (m.id !== this.currentId) return;
      this.schedule(m.id, m.audio, m.sampleRate, m.pause);
    } else if (m.type === 'done') {
      if (m.id !== this.currentId) return;
      const end = this.lastChunkEnd.get(m.id) ?? 0;
      const wait = Math.max(0, (end - (this.ctx?.currentTime ?? 0)) * 1000);
      setTimeout(() => this.finish(m.id), wait);
    } else if (m.type === 'error') {
      if (m.id === undefined) {
        const w = st ? st.waiter : this.loadWaiter;
        if (st) st.waiter = null;
        else this.loadWaiter = null;
        w?.reject(new Error(m.message));
      } else if (m.id === this.currentId) {
        console.warn(`${from} voice failed on a sentence`, m.message);
        this.failWaiters.get(m.id)?.();
        this.failWaiters.delete(m.id);
      }
    }
  }

  private audio(): AudioContext {
    if (!this.ctx) this.ctx = new AudioContext();
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  private schedule(id: number, pcm: Float32Array, rate: number, pause = 0) {
    const ctx = this.audio();
    const buf = ctx.createBuffer(1, pcm.length, rate);
    buf.copyToChannel(new Float32Array(pcm), 0);
    this.scheduleBuffer(id, buf, pause);
  }

  /**
   * Play a buffer after the sound already queued. `pause` is the silence (seconds at normal speed)
   * before the next part, so sentences and points do not run together. Speech ends when the sound
   * ends, not after the pause.
   */
  private scheduleBuffer(id: number, buf: AudioBuffer, pause = 0) {
    const ctx = this.audio();
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    const at = Math.max(ctx.currentTime + 0.02, this.playHead);
    src.start(at);
    this.lastChunkEnd.set(id, at + buf.duration);
    this.playHead = at + buf.duration + Math.max(0.08, pause / Math.max(0.5, this.rate));
    this.sources.push(src);
    src.onended = () => {
      this.sources = this.sources.filter((s) => s !== src);
    };
  }

  private finish(id: number) {
    this.doneWaiters.get(id)?.();
    this.doneWaiters.delete(id);
  }

  /** Stop the sound that plays or waits to play. */
  private cutAudio() {
    for (const s of this.sources) {
      try {
        s.stop();
      } catch {
        /* already stopped */
      }
    }
    this.sources = [];
    this.playHead = 0;
  }

  /** Stop all speech now. */
  stop() {
    this.token++;
    const old = this.currentId;
    this.currentId = 0;
    this.worker?.postMessage({ type: 'cancel' });
    for (const st of this.pipers.values()) st.worker?.postMessage({ type: 'cancel' });
    this.failWaiters.clear();
    this.cutAudio();
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    this.doneWaiters.get(old)?.();
    this.doneWaiters.delete(old);
    if (this.speaking) {
      this.speaking = false;
      this.onSpeaking?.(false);
    }
  }

  /** Speak text. It stops any speech that is playing. Resolves when speech ends or stops. */
  async say(text: string): Promise<void> {
    this.stop();
    // In an Indian language, numbers are spoken in that language too, not by the English voice.
    // Latin letters and words too, so the English voice never speaks inside an Indian language.
    const numbered = spellNumbers(text.trim(), this.lang);
    const clean = localizeLatin(numbered, this.lang);
    if (!clean) return;
    const token = this.token;
    this.speaking = true;
    this.onSpeaking?.(true);
    try {
      const lang = this.lang;
      let rest = clean;
      if (this.sarvam && this.sarvamKey) {
        // Sentence pieces: the next piece downloads while this one plays.
        // Sarvam reads English words inside Indian-language text itself, so it gets them as written.
        const chunks = packChunks(splitText(numbered));
        const fetchWav = (i: number) => {
          const p = sarvamSpeak(chunks[i], lang, this.sarvamKey, this.rate, this.sarvamSpeaker);
          p.catch(() => undefined);
          return p;
        };
        let i = 0;
        try {
          let next = fetchWav(0);
          for (; i < chunks.length; i++) {
            const wav = await next;
            if (i + 1 < chunks.length) next = fetchWav(i + 1);
            if (token !== this.token) return;
            await this.playWav(wav, token);
            if (token !== this.token) return;
          }
          return;
        } catch (e) {
          // The local voice says what Sarvam did not.
          console.warn('Sarvam voice failed; using local voice', e);
          if (token !== this.token) return;
          rest = localizeLatin(chunks.slice(i).join(' '), lang);
        }
      }
      const segs = lang === 'en' ? [{ text: rest, indic: false }] : splitScripts(rest);
      for (const [i, seg] of segs.entries()) {
        if (token !== this.token) return;
        if (!seg.indic) await this.sayEnglish(seg.text, token);
        else if (this.indicEngine === 'piper') await this.sayPiperIndic(seg.text, lang, token);
        else if (this.useMms(lang)) await this.sayMms(seg.text, lang, token);
        else await this.saySystem(seg.text, lang, token);
        // A sentence that ends where the script changes still gets its pause before the next voice starts.
        const gap = i < segs.length - 1 ? pauseAfter(seg.text) : 0;
        if (gap >= PAUSE.clause && token === this.token) await new Promise((r) => setTimeout(r, (gap * 1000) / Math.max(0.5, this.rate)));
      }
    } finally {
      if (token === this.token) {
        this.speaking = false;
        this.onSpeaking?.(false);
      }
    }
  }

  /** Piper for an Indian language. If Piper fails, MMS speaks. If MMS fails, the system voice speaks, if the device has one. */
  private async sayPiperIndic(text: string, lang: Lang, token: number): Promise<void> {
    const v = piperVoiceForLang(lang);
    const st = v ? this.pipers.get(v.id) : undefined;
    if (v && st) {
      await this.waitFor(st.loading, 60000);
      if (token !== this.token) return;
      if (st.ready && (await this.speakWorker(st.worker, '', text))) return;
      if (token !== this.token) return;
    }
    // Piper is not ready or it failed. Try MMS.
    try {
      await this.waitFor(this.loadMms(lang), 60000);
      if (token !== this.token) return;
      if (this.mmsReady.has(lang)) {
        await this.sayMms(text, lang, token);
        return;
      }
    } catch (e) {
      console.warn('MMS voice failed', e);
    }
    if (token !== this.token) return;
    if ('speechSynthesis' in window && window.speechSynthesis.getVoices().length) await this.saySystem(text, lang, token);
    else console.warn('No voice could speak this text');
  }

  private useMms(lang: Lang): boolean {
    if (!this.mmsReady.has(lang)) return false;
    if (this.indicEngine === 'mms' || this.sarvam) return true;
    return this.indicEngine === 'auto' && !hasSystemVoice(lang);
  }

  private sayOnce(run: (id: number) => void): Promise<void> {
    const id = this.nextId++;
    this.currentId = id;
    const done = new Promise<void>((resolve) => this.doneWaiters.set(id, resolve));
    run(id);
    return done;
  }

  /** Wait for a voice that is still loading, but not for ever. */
  private async waitFor(loading: Promise<void> | null, ms: number) {
    if (loading) await Promise.race([loading.catch(() => undefined), new Promise((r) => setTimeout(r, ms))]);
  }

  /**
   * Send one text to a voice worker. Resolves true when the speech ends or is stopped.
   * Resolves false when the worker fails. Then the caller speaks with another voice.
   */
  private speakWorker(worker: Worker | null, voice: string, text: string): Promise<boolean> {
    if (!worker) return Promise.resolve(false);
    return new Promise((resolve) => {
      const id = this.nextId++;
      this.currentId = id;
      this.doneWaiters.set(id, () => resolve(true));
      this.failWaiters.set(id, () => {
        this.doneWaiters.delete(id);
        // Part of the text may already play. Cut it, so the next voice says the whole text once.
        this.cutAudio();
        this.lastChunkEnd.delete(id);
        resolve(false);
      });
      this.audio();
      worker.postMessage({ type: 'speak', id, text, voice, speed: this.rate });
    });
  }

  private async sayEnglish(text: string, token: number): Promise<void> {
    // Wait for the chosen voice (female) instead of a system voice, so the voice never changes.
    // It preloads when the page opens, so this wait is usually short.
    if (this.engine === 'system') return this.saySystem(text, 'en', token);
    if (this.engine === 'piper-in') {
      const st = this.pipers.get('en-in');
      await this.waitFor(st?.loading ?? null, 60000);
      if (token !== this.token) return;
      if (st?.ready && (await this.speakWorker(st.worker, '', text))) return;
    } else if (this.engine === 'kokoro-in') {
      await this.waitFor(this.kokoroByVoice.get(KOKORO_INDIAN_VOICE) ?? null, 30000);
      if (token !== this.token) return;
      if (this.kokoroVoices.has(KOKORO_INDIAN_VOICE) && (await this.speakWorker(this.worker, KOKORO_INDIAN_VOICE, text))) return;
    }
    if (token !== this.token) return;
    // Plain Kokoro, or the Indian voice failed. Kokoro af_heart is the fallback. Load it if needed.
    const voice = this.engine === 'kokoro' ? this.voice : KOKORO_DEFAULT_VOICE;
    if (this.engine !== 'kokoro') this.loadKokoro(this.preferGpu, voice).catch(() => undefined);
    await this.waitFor(this.kokoroLoading, 30000);
    if (token !== this.token) return;
    if (this.kokoroReady && (await this.speakWorker(this.worker, voice, text))) return;
    if (token !== this.token) return;
    // Last choice: the system voice. A device with no system voice would give silence, so skip it then.
    if ('speechSynthesis' in window && window.speechSynthesis.getVoices().length) await this.saySystem(text, 'en', token);
    else console.warn('No voice could speak this text');
  }

  private async sayMms(text: string, lang: Lang, token: number): Promise<void> {
    // Speak sentence by sentence, so the first words play soon.
    const parts = splitSpeech(text);
    const id = this.nextId++;
    this.currentId = id;
    const jobs = parts.map((p) => {
      const jid = this.nextId++;
      return new Promise<{ audio: Float32Array; sampleRate: number }>((resolve, reject) => {
        this.mmsWaiters.set(jid, { resolve, reject });
        this.mms!.postMessage({ type: 'speak', id: jid, lang, text: p.text });
      });
    });
    for (const [i, job] of jobs.entries()) {
      let a: { audio: Float32Array; sampleRate: number };
      try {
        a = await job;
      } catch {
        continue;
      }
      if (token !== this.token) return;
      this.schedule(id, a.audio, a.sampleRate, parts[i].pause);
    }
    if (token !== this.token) return;
    const end = this.lastChunkEnd.get(id) ?? 0;
    await new Promise((r) => setTimeout(r, Math.max(0, (end - (this.ctx?.currentTime ?? 0)) * 1000)));
  }

  private async playWav(bytes: ArrayBuffer, token: number) {
    const ctx = this.audio();
    const buf = await ctx.decodeAudioData(bytes);
    if (token !== this.token) return;
    const id = this.nextId++;
    this.currentId = id;
    this.scheduleBuffer(id, buf);
    const end = this.lastChunkEnd.get(id) ?? 0;
    await new Promise((r) => setTimeout(r, Math.max(0, (end - ctx.currentTime) * 1000)));
  }

  /** System voice, part by part, with the same pauses as the other voices. */
  private async saySystem(text: string, lang: Lang, token: number): Promise<void> {
    const parts = splitTimed(text);
    for (const [i, p] of parts.entries()) {
      if (token !== this.token) return;
      await this.sayOnce((id) => this.systemSay(id, p.text, lang));
      if (i < parts.length - 1 && token === this.token) await new Promise((r) => setTimeout(r, (p.pause * 1000) / Math.max(0.5, this.rate)));
    }
  }

  private systemSay(id: number, text: string, lang: Lang) {
    if (!('speechSynthesis' in window)) {
      this.finish(id);
      return;
    }
    const u = new SpeechSynthesisUtterance(text);
    u.rate = this.rate;
    u.lang = BCP[lang];
    const v = pickVoice(window.speechSynthesis.getVoices(), lang);
    if (v) u.voice = v;
    // Watchdog: some browsers never fire "end" (for example before the first user click).
    // The conversation must never hang on the voice.
    const limit = setTimeout(() => this.finish(id), 3000 + (text.length * 110) / Math.max(0.5, this.rate));
    const done = () => {
      clearTimeout(limit);
      this.finish(id);
    };
    u.onend = done;
    u.onerror = done;
    window.speechSynthesis.speak(u);
  }
}

/** Short tones. They tell the student when the microphone starts and stops. */
export class Earcons {
  private ctx: AudioContext | null = null;
  private tone(freqs: number[], dur = 0.09, gain = 0.25) {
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
      g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + dur + 0.02);
      t += dur + 0.03;
    }
  }
  /** "Ting": your turn to speak. Bright and short, unlike any voice. */
  listening() {
    this.tone([1320, 1760], 0.06);
  }
  /** Soft low blip: the app hears you. */
  heard() {
    this.tone([392], 0.04, 0.08);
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
