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

export class Recorder {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private node: AudioWorkletNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private chunks: Float32Array[] = [];
  private length = 0;
  private active = false;
  onLevel: ((rms: number) => void) | null = null;

  get recording() {
    return this.active;
  }

  /** Ask for the microphone once. Keep it open so recording starts with no delay. */
  async init(): Promise<void> {
    if (this.ctx) return;
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
    await this.ctx.audioWorklet.addModule(`${import.meta.env.BASE_URL}recorder-worklet.js`);
    this.source = this.ctx.createMediaStreamSource(this.stream);
    this.node = new AudioWorkletNode(this.ctx, 'recorder-processor');
    this.node.port.onmessage = (e: MessageEvent<Float32Array>) => {
      if (!this.active) return;
      const buf = e.data;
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
