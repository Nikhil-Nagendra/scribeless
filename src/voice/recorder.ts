// Microphone recorder. It records raw audio, then prepares it for Whisper.
// It keeps the student's audio so a person can listen to it again.

export const TARGET_RATE = 16000;
const MAX_SECONDS = 300;

export interface Recording {
  pcm16k: Float32Array; // trimmed, for speech-to-text
  wav: Blob; // full take, for review
  seconds: number;
  speechSeconds: number;
  peak: number;
}

export interface ListenOptions {
  /** End the take after this much silence (ms). Students pause to think, so answers use a long value. */
  silenceMs?: number;
  /** Give up when no speech starts in this time (ms). 0 = wait forever. */
  noSpeechMs?: number;
  /** Cut a long take at a short pause after this many seconds, so each part fits one Whisper window. */
  softMaxSeconds?: number;
  hardMaxSeconds?: number;
  signal?: AbortSignal;
  onSpeechStart?: () => void;
  /** A short sound was not speech; still listening. */
  onNoise?: () => void;
}

/** Simple energy voice detector with an adaptive noise floor. Pure, so tests can drive it. */
export class Vad {
  floor = 0.004;
  speaking = false;
  private above = 0;
  private below = 0;
  voicedFrames = 0;
  private warm = 0;
  private frameMs: number;
  private silenceMs: number;
  constructor(frameMs: number, silenceMs: number, floor?: number) {
    this.frameMs = frameMs;
    this.silenceMs = silenceMs;
    // A floor from the last take means the room is already measured.
    if (floor !== undefined) {
      this.floor = floor;
      this.warm = Infinity;
    }
  }
  /** Feed one frame RMS. Returns 'start', 'end' or null. */
  push(rms: number): 'start' | 'end' | null {
    // Measure the room for the first 300 ms before deciding anything.
    if (this.warm * this.frameMs < 300) {
      this.floor = this.warm === 0 ? Math.min(rms, 0.05) : (this.floor * this.warm + Math.min(rms, 0.05)) / (this.warm + 1);
      this.warm++;
      return null;
    }
    const on = Math.max(0.012, this.floor * 3.5);
    const off = Math.max(0.008, this.floor * 2.2);
    if (!this.speaking) {
      // Learn the room noise only while nobody speaks.
      this.floor = this.floor * 0.97 + Math.min(rms, 0.05) * 0.03;
      this.above = rms > on ? this.above + 1 : 0;
      if (this.above * this.frameMs >= 60) {
        this.speaking = true;
        this.below = 0;
        this.voicedFrames = this.above;
        return 'start';
      }
      return null;
    }
    if (rms > off) {
      this.below = 0;
      this.voicedFrames++;
    } else this.below++;
    if (this.below * this.frameMs >= this.silenceMs) {
      this.speaking = false;
      this.above = 0;
      return 'end';
    }
    return null;
  }
  /** Silence so far in the current take (ms). */
  get silentForMs() {
    return this.below * this.frameMs;
  }
}

export class Recorder {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private node: AudioWorkletNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private chunks: Float32Array[] = [];
  private length = 0;
  private active = false;
  private frameHook: ((buf: Float32Array) => void) | null = null;
  private floor: number | undefined;
  onLevel: ((rms: number) => void) | null = null;

  get recording() {
    return this.active;
  }

  /** Ask for the microphone once. Keep it open so recording starts with no delay. */
  private opening: Promise<void> | null = null;

  /** Open the microphone once. Calls at the same time share one open. */
  init(): Promise<void> {
    if (this.ctx) return Promise.resolve();
    this.opening ??= this.open().catch((e) => {
      this.opening = null;
      throw e;
    });
    return this.opening;
  }

  private async open(): Promise<void> {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
    await this.ctx.audioWorklet.addModule(`${import.meta.env.BASE_URL}recorder-worklet.js`);
    this.source = this.ctx.createMediaStreamSource(this.stream);
    this.node = new AudioWorkletNode(this.ctx, 'recorder-processor');
    this.node.port.onmessage = (e: MessageEvent<Float32Array>) => {
      const buf = e.data;
      this.frameHook?.(buf);
      if (!this.active) return;
      if (this.length + buf.length > MAX_SECONDS * (this.ctx?.sampleRate ?? 48000)) return;
      this.chunks.push(buf);
      this.length += buf.length;
      if (this.onLevel) {
        let s = 0;
        for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
        this.onLevel(Math.sqrt(s / buf.length));
      }
    };
    this.source.connect(this.node);
    // The node must connect to an output to run. Use zero gain so no sound plays.
    const mute = this.ctx.createGain();
    mute.gain.value = 0;
    this.node.connect(mute).connect(this.ctx.destination);
  }

  async start(): Promise<void> {
    await this.init();
    if (this.ctx?.state === 'suspended') await this.ctx.resume();
    this.chunks = [];
    this.length = 0;
    this.active = true;
  }

  async stop(): Promise<Recording> {
    this.active = false;
    const rate = this.ctx?.sampleRate ?? 48000;
    const raw = new Float32Array(this.length);
    let off = 0;
    for (const c of this.chunks) {
      raw.set(c, off);
      off += c.length;
    }
    this.chunks = [];
    this.length = 0;
    const pcm = rate === TARGET_RATE ? raw : await resample(raw, rate, TARGET_RATE);
    const { trimmed, speechSeconds, peak } = trimSilence(pcm, TARGET_RATE);
    return {
      pcm16k: normalize(trimmed, peak),
      wav: encodeWav(pcm, TARGET_RATE),
      seconds: pcm.length / TARGET_RATE,
      speechSeconds,
      peak,
    };
  }

  /**
   * Watch the microphone while the app speaks. Call onLoud when the student talks over the voice
   * (loud for minMs). Echo cancellation removes most of our own voice; the threshold is high for the rest.
   */
  watch(o: { signal: AbortSignal; onLoud: () => void; minMs?: number }) {
    if (!this.ctx || this.frameHook || this.active) return;
    const frameMs = (1024 / this.ctx.sampleRate) * 1000;
    const floor = this.floor ?? 0.004;
    const on = Math.max(0.05, floor * 8);
    let loud = 0;
    const hook = (buf: Float32Array) => {
      let s = 0;
      for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
      const rms = Math.sqrt(s / buf.length);
      loud = rms > on ? loud + 1 : Math.max(0, loud - 1);
      if (loud * frameMs >= (o.minMs ?? 300)) {
        stop();
        o.onLoud();
      }
    };
    const stop = () => {
      if (this.frameHook === hook) this.frameHook = null;
    };
    this.frameHook = hook;
    o.signal.addEventListener('abort', stop, { once: true });
  }

  get listening() {
    return this.frameHook !== null;
  }

  /**
   * Hands-free take. Wait for speech, record it, and stop after a pause.
   * Returns null when no speech came, or when the signal aborts.
   */
  async listen(o: ListenOptions = {}): Promise<Recording | null> {
    await this.init();
    if (this.ctx?.state === 'suspended') await this.ctx.resume();
    if (this.active || this.frameHook) throw new Error('The microphone is busy');
    const rate = this.ctx!.sampleRate;
    const frameMs = (1024 / rate) * 1000;
    const vad = new Vad(frameMs, o.silenceMs ?? 1800, this.floor);
    const pre: Float32Array[] = [];
    const PRE = Math.ceil(400 / frameMs);
    const take: Float32Array[] = [];
    const startedAt = performance.now();
    return new Promise<Recording | null>((resolve) => {
      let done = false;
      const finish = async (keep: boolean) => {
        if (done) return;
        done = true;
        if (Number.isFinite(vad.floor)) this.floor = Math.max(0.002, Math.min(0.05, vad.floor));
        this.frameHook = null;
        o.signal?.removeEventListener('abort', onAbort);
        if (!keep) return resolve(null);
        this.chunks = take;
        this.length = take.reduce((n, c) => n + c.length, 0);
        resolve(await this.stop());
      };
      const onAbort = () => void finish(false);
      o.signal?.addEventListener('abort', onAbort);
      if (o.signal?.aborted) return void finish(false);
      this.frameHook = (buf) => {
        let s = 0;
        for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
        const rms = Math.sqrt(s / buf.length);
        this.onLevel?.(rms);
        const ev = vad.push(rms);
        if (!vad.speaking && ev !== 'end') {
          pre.push(buf);
          if (pre.length > PRE) pre.shift();
          if (o.noSpeechMs && performance.now() - startedAt > o.noSpeechMs) void finish(false);
          return;
        }
        if (ev === 'start') {
          take.push(...pre);
          pre.length = 0;
          o.onSpeechStart?.();
        }
        take.push(buf);
        const secs = (take.length * 1024) / rate;
        const cut = secs >= (o.hardMaxSeconds ?? 29) || (secs >= (o.softMaxSeconds ?? 24) && vad.silentForMs >= 300);
        if (ev === 'end' || cut) {
          // A very short noise (a cough, a click) is not speech. Keep listening.
          if (vad.voicedFrames * frameMs < 200 && !cut) {
            take.length = 0;
            o.onNoise?.();
            return;
          }
          void finish(true);
        }
      };
    });
  }

  /** Stop the microphone fully. */
  async close() {
    this.active = false;
    this.stream?.getTracks().forEach((t) => t.stop());
    await this.ctx?.close();
    this.ctx = null;
  }
}

async function resample(input: Float32Array, from: number, to: number): Promise<Float32Array> {
  if (input.length === 0) return new Float32Array(0);
  const outLen = Math.ceil((input.length * to) / from);
  const off = new OfflineAudioContext(1, outLen, to);
  const buf = off.createBuffer(1, input.length, from);
  buf.copyToChannel(new Float32Array(input), 0);
  const src = off.createBufferSource();
  src.buffer = buf;
  src.connect(off.destination);
  src.start();
  const rendered = await off.startRendering();
  return rendered.getChannelData(0).slice();
}

/**
 * Remove silence at the start and the end. Keep a short pad.
 * Whisper can invent words when it gets only silence, so we measure speech time.
 */
export function trimSilence(pcm: Float32Array, rate: number) {
  const frame = Math.round(rate * 0.02);
  const n = Math.floor(pcm.length / frame);
  const rms = new Float32Array(n);
  let peak = 0;
  for (let f = 0; f < n; f++) {
    let s = 0;
    for (let i = f * frame; i < (f + 1) * frame; i++) {
      const v = pcm[i];
      s += v * v;
      const a = Math.abs(v);
      if (a > peak) peak = a;
    }
    rms[f] = Math.sqrt(s / frame);
  }
  if (n === 0) return { trimmed: pcm, speechSeconds: 0, peak };
  // Noise floor: the quietest 10% of frames.
  const sorted = Array.from(rms).sort((a, b) => a - b);
  const floor = sorted[Math.floor(n * 0.1)] ?? 0;
  const threshold = Math.max(0.006, floor * 3);
  let first = -1;
  let last = -1;
  let voiced = 0;
  for (let f = 0; f < n; f++) {
    if (rms[f] > threshold) {
      voiced++;
      if (first < 0) first = f;
      last = f;
    }
  }
  if (first < 0) return { trimmed: new Float32Array(0), speechSeconds: 0, peak };
  const pad = Math.round(0.25 / 0.02);
  const a = Math.max(0, first - pad) * frame;
  const b = Math.min(pcm.length, (last + 1 + pad) * frame);
  return { trimmed: pcm.slice(a, b), speechSeconds: voiced * 0.02, peak };
}

function normalize(pcm: Float32Array, peak: number): Float32Array {
  if (peak <= 0 || peak > 0.5) return pcm;
  const g = Math.min(8, 0.9 / peak);
  const out = new Float32Array(pcm.length);
  for (let i = 0; i < pcm.length; i++) out[i] = pcm[i] * g;
  return out;
}

export function encodeWav(pcm: Float32Array, rate: number): Blob {
  const buf = new ArrayBuffer(44 + pcm.length * 2);
  const v = new DataView(buf);
  const w = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  w(0, 'RIFF');
  v.setUint32(4, 36 + pcm.length * 2, true);
  w(8, 'WAVE');
  w(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, 'data');
  v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) {
    const s = Math.max(-1, Math.min(1, pcm[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buf], { type: 'audio/wav' });
}
