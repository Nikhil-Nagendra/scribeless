// Microphone recorder. It records raw audio, then prepares it for Whisper.
// It keeps the student's audio so a person can listen to it again.

export const TARGET_RATE = 16000;
const MAX_SECONDS = 300;

/** True when a key take holds the most audio it may hold. Pure; tested. */
export function takeFull(samples: number, rate: number, maxSeconds = MAX_SECONDS): boolean {
  return samples >= maxSeconds * rate;
}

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
  /**
   * The student has been quiet for `pauseMs` but the take has not ended yet. Gets the take so far,
   * so speech-to-text can start early. Called again after each new pause.
   */
  onPause?: (rec: Promise<Recording>) => void;
  /** The student spoke again after onPause. The early take is out of date. */
  onResume?: () => void;
  /** Quiet time (ms) before onPause. */
  pauseMs?: number;
}

/**
 * Finds pauses inside a take, so speech-to-text can start before the take ends. "Loud" is any
 * sound that the final take could keep, so an early take is used only when nothing but silence
 * came after it. Pure, so tests can drive it.
 */
export class PauseWatch {
  private quiet = 0;
  snapped = false;
  private frameMs: number;
  private afterMs: number;
  constructor(frameMs: number, afterMs: number) {
    this.frameMs = frameMs;
    this.afterMs = afterMs;
  }
  /** Feed one frame. Returns 'snap' at a new pause, 'resume' when sound comes after a snap, or null. */
  push(loud: boolean): 'snap' | 'resume' | null {
    if (loud) {
      this.quiet = 0;
      if (this.snapped) {
        this.snapped = false;
        return 'resume';
      }
      return null;
    }
    this.quiet++;
    if (!this.snapped && this.quiet * this.frameMs >= this.afterMs) {
      this.snapped = true;
      return 'snap';
    }
    return null;
  }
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

/** Why the microphone is not working. Each has its own spoken message. */
export type MicProblem = 'denied' | 'missing' | 'busy' | 'lost' | 'other';

/** Sort a getUserMedia error into a problem the student can be told about. Pure; tested. */
export function micProblem(e: unknown): MicProblem {
  const name = (e as { name?: string } | null)?.name ?? '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') return 'denied';
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') return 'missing';
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') return 'busy';
  if (name === 'MicLostError') return 'lost';
  return 'other';
}

/**
 * Microphone settings for dictation. Echo cancellation keeps the app's own voice out of the
 * recording when the student uses speakers. Noise suppression helps in a noisy hall. Auto gain
 * lifts a quiet voice on a cheap microphone. Pure; tested.
 */
export function audioConstraints(deviceId?: string): MediaTrackConstraints {
  const c: MediaTrackConstraints = { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true };
  if (deviceId) c.deviceId = { exact: deviceId };
  return c;
}

/** Error thrown when the open microphone goes away (unplugged, or taken by the system). */
export class MicLostError extends Error {
  name = 'MicLostError';
  constructor() {
    super('The microphone was disconnected');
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
  /** Called once when a key take reaches the length limit. The owner must stop the take. */
  onFull: (() => void) | null = null;
  private full = false;
  /** The microphone the helper chose. Empty = the system default. */
  deviceId = '';
  /** The chosen microphone was missing, so the system default is open instead. */
  usingFallback = false;
  /** Name of the open microphone (empty until the browser has permission). */
  label = '';
  private taps = new Set<(rms: number, peak: number) => void>();
  private lostHooks = new Set<() => void>();
  private watching = false;
  /** Called when the open microphone stops (unplugged). The recorder is closed; init() opens it again. */
  onLost: (() => void) | null = null;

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

  get isOpen() {
    return this.ctx !== null;
  }

  private async getStream(): Promise<MediaStream> {
    const md = navigator.mediaDevices;
    if (!md?.getUserMedia) throw Object.assign(new Error('This browser cannot use a microphone here'), { name: 'NotFoundError' });
    this.usingFallback = false;
    if (this.deviceId) {
      try {
        return await md.getUserMedia({ audio: audioConstraints(this.deviceId) });
      } catch (e) {
        // The chosen microphone is not plugged in. Use the system default so the exam can go on.
        if (micProblem(e) !== 'missing') throw e;
        this.usingFallback = true;
      }
    }
    return md.getUserMedia({ audio: audioConstraints() });
  }

  private async open(): Promise<void> {
    const stream = await this.getStream();
    this.stream = stream;
    const track = stream.getAudioTracks()[0];
    this.label = track?.label ?? '';
    track?.addEventListener('ended', () => {
      if (this.stream === stream) this.lose();
    });
    this.watchDevices();
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
    await this.ctx.audioWorklet.addModule(`${import.meta.env.BASE_URL}recorder-worklet.js`);
    this.source = this.ctx.createMediaStreamSource(this.stream);
    this.node = new AudioWorkletNode(this.ctx, 'recorder-processor');
    this.node.port.onmessage = (e: MessageEvent<Float32Array>) => {
      const buf = e.data;
      if (this.taps.size) {
        let s = 0;
        let peak = 0;
        for (let i = 0; i < buf.length; i++) {
          const v = buf[i];
          s += v * v;
          const a = v < 0 ? -v : v;
          if (a > peak) peak = a;
        }
        const rms = Math.sqrt(s / buf.length);
        for (const t of this.taps) t(rms, peak);
      }
      this.frameHook?.(buf);
      if (!this.active) return;
      this.chunks.push(buf);
      this.length += buf.length;
      // The take is full. End it like a pause would, so the audio is transcribed and nothing is dropped.
      if (!this.full && takeFull(this.length, this.ctx?.sampleRate ?? 48000)) {
        this.full = true;
        this.onFull?.();
      }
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

  /** The microphone stopped. Close everything so the next init() opens it again, and tell listeners. */
  private lose() {
    this.active = false;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    void this.ctx?.close().catch(() => undefined);
    this.ctx = null;
    this.node = null;
    this.source = null;
    this.opening = null;
    for (const h of [...this.lostHooks]) h();
    this.frameHook = null;
    this.onLost?.();
  }

  /** Watch for microphones plugged in or out. */
  private watchDevices() {
    const md = navigator.mediaDevices;
    if (this.watching || !md?.addEventListener) return;
    this.watching = true;
    md.addEventListener('devicechange', () => void this.checkDevices());
  }

  private async checkDevices() {
    if (!this.stream) return;
    const track = this.stream.getAudioTracks()[0];
    const id = track?.getSettings?.().deviceId;
    let list: MediaDeviceInfo[] = [];
    try {
      list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
    } catch {
      return;
    }
    // Some browsers do not end the track when the device goes. Check the list too.
    if (track?.readyState === 'ended' || (id && id !== 'default' && list.length && !list.some((d) => d.deviceId === id))) return this.lose();
    // The chosen microphone came back while we use the default: switch back at the next quiet moment.
    if (this.usingFallback && this.deviceId && list.some((d) => d.deviceId === this.deviceId)) this.switchWanted = true;
  }

  private switchWanted = false;

  /** Choose a microphone. An open microphone changes at the next quiet moment. */
  setDevice(id: string) {
    if (id === this.deviceId) return;
    this.deviceId = id;
    if (!this.ctx) return;
    if (this.active || this.frameHook) this.switchWanted = true;
    else void this.close();
  }

  /** Reopen with the chosen microphone when nothing is recording. */
  private async maybeSwitch() {
    if (!this.switchWanted || this.active || this.frameHook) return;
    this.switchWanted = false;
    await this.close();
  }

  /** Get each frame's level (rms and peak), for a level meter. Returns a function that stops it. */
  tap(fn: (rms: number, peak: number) => void): () => void {
    if (this.ctx?.state === 'suspended') void this.ctx.resume();
    this.taps.add(fn);
    return () => void this.taps.delete(fn);
  }

  async start(): Promise<void> {
    await this.maybeSwitch();
    await this.init();
    if (this.ctx?.state === 'suspended') await this.ctx.resume();
    this.chunks = [];
    this.length = 0;
    this.full = false;
    this.active = true;
  }

  async stop(sampleRate?: number): Promise<Recording> {
    this.active = false;
    const rate = sampleRate ?? this.ctx?.sampleRate ?? 48000;
    const chunks = this.chunks;
    this.chunks = [];
    this.length = 0;
    return buildRecording(chunks, rate);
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
    await this.maybeSwitch();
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
    const pauses = o.onPause ? new PauseWatch(frameMs, o.pauseMs ?? 700) : null;
    return new Promise<Recording | null>((resolve, reject) => {
      let done = false;
      const finish = async (keep: boolean, lost = false) => {
        if (done) return;
        done = true;
        if (Number.isFinite(vad.floor)) this.floor = Math.max(0.002, Math.min(0.05, vad.floor));
        this.frameHook = null;
        o.signal?.removeEventListener('abort', onAbort);
        this.lostHooks.delete(onLost);
        if (!keep) return lost ? reject(new MicLostError()) : resolve(null);
        this.chunks = take;
        this.length = take.reduce((n, c) => n + c.length, 0);
        resolve(await this.stop(rate));
      };
      const onAbort = () => void finish(false);
      // Unplugged in the middle of a take: keep what the student already said.
      const onLost = () => void finish(vad.speaking && vad.voicedFrames * frameMs >= 200, true);
      this.lostHooks.add(onLost);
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
        if (pauses && ev !== 'start') {
          // Below the voice detector's own level, but loud enough that the final trim could keep it.
          const loud = rms > Math.max(0.006, vad.floor * 2);
          const p = pauses.push(loud);
          if (p === 'resume') o.onResume?.();
          else if (p === 'snap' && vad.voicedFrames * frameMs >= 200) o.onPause?.(buildRecording(take.slice(), rate));
        }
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

  /** Stop the microphone fully. The next init() opens it again. */
  async close() {
    this.active = false;
    const s = this.stream;
    const c = this.ctx;
    this.stream = null;
    this.ctx = null;
    this.node = null;
    this.source = null;
    this.opening = null;
    s?.getTracks().forEach((t) => t.stop());
    await c?.close().catch(() => undefined);
  }

  /**
   * Wait until the microphone opens. Try again when a device is plugged in, when the permission
   * changes, and every few seconds. Rejects only when the signal aborts.
   */
  async waitForMic(signal: AbortSignal, everyMs = 3000): Promise<void> {
    const md = navigator.mediaDevices;
    while (!signal.aborted) {
      try {
        await this.init();
        return;
      } catch {
        /* still missing */
      }
      if (signal.aborted) break;
      await new Promise<void>((resolve) => {
        const done = () => {
          clearTimeout(timer);
          md?.removeEventListener?.('devicechange', done);
          signal.removeEventListener('abort', done);
          resolve();
        };
        const timer = setTimeout(done, everyMs);
        md?.addEventListener?.('devicechange', done);
        signal.addEventListener('abort', done);
      });
    }
    throw new DOMException('Aborted', 'AbortError');
  }
}

/** Join raw microphone chunks and make a 16 kHz take. */
async function buildRecording(chunks: Float32Array[], rate: number): Promise<Recording> {
  const raw = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
  let off = 0;
  for (const c of chunks) {
    raw.set(c, off);
    off += c.length;
  }
  const pcm = rate === TARGET_RATE ? raw : await resample(raw, rate, TARGET_RATE);
  return recordingFrom(pcm);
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

/** Build a take from 16 kHz audio: trimmed and louder for speech-to-text, full for review. */
export function recordingFrom(pcm: Float32Array): Recording {
  const { trimmed, speechSeconds, peak } = trimSilence(pcm, TARGET_RATE);
  return {
    pcm16k: normalize(trimmed, peak),
    wav: encodeWav(pcm, TARGET_RATE),
    seconds: pcm.length / TARGET_RATE,
    speechSeconds,
    peak,
  };
}

/** Read the samples back from a WAV that encodeWav made (16-bit mono). Pure; tested. */
export function decodeWav(buf: ArrayBuffer): { pcm: Float32Array; rate: number } {
  const v = new DataView(buf);
  const tag = (o: number) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
  if (buf.byteLength < 44 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('Not a WAV file');
  let off = 12;
  let rate = TARGET_RATE;
  while (off + 8 <= buf.byteLength) {
    const id = tag(off);
    const size = v.getUint32(off + 4, true);
    if (id === 'fmt ') rate = v.getUint32(off + 12, true);
    if (id === 'data') {
      const n = Math.floor(Math.min(size, buf.byteLength - off - 8) / 2);
      const pcm = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const x = v.getInt16(off + 8 + i * 2, true);
        pcm[i] = x < 0 ? x / 0x8000 : x / 0x7fff;
      }
      return { pcm, rate };
    }
    off += 8 + size + (size & 1);
  }
  throw new Error('No audio in the WAV file');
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
