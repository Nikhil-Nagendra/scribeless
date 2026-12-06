/// <reference lib="webworker" />
// Piper voice worker. It runs one open-source Piper model in the browser. The load message names the voice.
// Steps: espeak-ng turns text into phonemes (WebAssembly), the model turns phonemes into sound (ONNX Runtime).
import * as ort from 'onnxruntime-web';
import createPiperPhonemize, { type PiperPhonemizeModule } from '@diffusionstudio/piper-wasm/build/piper_phonemize.js';
import type { TtsRequest, TtsResponse } from './types';
import { audioLooksValid, phonemesToIds, splitText } from './tts-text';
import { asPiperVoiceId, PIPER_VOICES, piperConfigUrl, piperModelUrl, pickSpeakerId, speakerFeed, type PiperVoice } from './piper-voices';

const BASE = import.meta.env.BASE_URL;
// Run ONNX Runtime from this site, not from a CDN. (The Vite dev server blocks imports from public/, so dev keeps the CDN.)
if (!import.meta.env.DEV) ort.env.wasm.wasmPaths = `${BASE}ort/`;
ort.env.wasm.numThreads = 1;

// The model files come from Hugging Face. They are saved in the Cache API, so later starts work offline.
const CACHE = 'piper-models';

interface PiperConfig {
  audio: { sample_rate: number };
  espeak: { voice: string };
  inference: { noise_scale: number; length_scale: number; noise_w: number };
  phoneme_id_map: Record<string, number[]>;
  /** Empty or missing for a model with one speaker. */
  speaker_id_map?: Record<string, number>;
}

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const post = (m: TtsResponse, t: Transferable[] = []) => ctx.postMessage(m, t);

let session: ort.InferenceSession | null = null;
let config: PiperConfig | null = null;
let sid: number | null = null;
let phonemizer: PiperPhonemizeModule | null = null;
let onLine: ((line: string) => void) | null = null;
let current = 0;
let lock: Promise<unknown> = Promise.resolve();

/** Download a file, or read it from the cache. The cache gets the file only when the download is complete. */
async function fetchCached(url: string, onBytes?: (loaded: number, total: number) => void): Promise<ArrayBuffer> {
  let cache: Cache | null = null;
  try {
    cache = await caches.open(CACHE);
    const hit = await cache.match(url);
    if (hit) return await hit.arrayBuffer();
  } catch {
    cache = null;
  }
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Download failed (${res.status}): ${url}`);
  const total = Number(res.headers.get('content-length')) || 0;
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    loaded += value.length;
    onBytes?.(loaded, total || loaded);
  }
  if (total && loaded !== total) throw new Error('Download was cut short');
  const bytes = new Uint8Array(loaded);
  let at = 0;
  for (const p of parts) {
    bytes.set(p, at);
    at += p.length;
  }
  try {
    await cache?.put(url, new Response(bytes, { headers: { 'content-type': 'application/octet-stream' } }));
  } catch (e) {
    console.warn('Could not save the Piper model for offline use', e);
  }
  return bytes.buffer;
}

async function startPhonemizer(): Promise<PiperPhonemizeModule> {
  // One module serves every call. "noExitRuntime" keeps it alive after callMain.
  return createPiperPhonemize({
    print: (line) => onLine?.(line),
    printErr: (line) => console.debug('espeak-ng:', line),
    noExitRuntime: true,
    locateFile: (name) => `${BASE}piper/${name.endsWith('.wasm') ? 'piper_phonemize.wasm' : 'piper_phonemize.data'}`,
  });
}

/** Phonemes of one sentence. */
async function phonemize(text: string, voice: string): Promise<string[]> {
  phonemizer ??= await startPhonemizer();
  const mod = phonemizer;
  let out: string | null = null;
  onLine = (line) => {
    out = line;
  };
  mod.callMain(['-l', voice, '--input', JSON.stringify([{ text }]), '--espeak_data', '/espeak-ng-data']);
  onLine = null;
  if (!out) throw new Error('The phonemizer gave no output');
  return (JSON.parse(out) as { phonemes: string[] }).phonemes;
}

async function synth(text: string, speed: number): Promise<{ pcm: Float32Array; sampleRate: number }> {
  if (!session || !config) throw new Error('Voice model is not loaded');
  const cfg = config;
  const ids = phonemesToIds(await phonemize(text, cfg.espeak.voice), cfg.phoneme_id_map);
  const feeds: Record<string, ort.Tensor> = {
    input: new ort.Tensor('int64', BigInt64Array.from(ids, (n) => BigInt(n)), [1, ids.length]),
    input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
    // Noise, length (a larger number is slower speech) and noise width.
    scales: new ort.Tensor('float32', Float32Array.from([cfg.inference.noise_scale, cfg.inference.length_scale / Math.max(0.3, speed), cfg.inference.noise_w]), [3]),
  };
  // A model with many speakers needs the speaker number.
  const speaker = speakerFeed(session.inputNames, sid);
  if (speaker) feeds.sid = new ort.Tensor('int64', BigInt64Array.from(speaker), [1]);
  const out = await session.run(feeds);
  const pcm = new Float32Array((out.output as ort.Tensor).data as Float32Array);
  if (!audioLooksValid(pcm)) throw new Error('The voice made no sound');
  return { pcm, sampleRate: cfg.audio.sample_rate };
}

// A short sentence for each language, for the warm-up. The text must have phonemes in that language.
const WARM_UP: Record<string, string> = { hi: 'नमस्ते।', kn: 'ನಮಸ್ಕಾರ.', ta: 'வணக்கம்.', te: 'నమస్కారం.' };

async function load(voice: PiperVoice) {
  if (!session) {
    const files = new Map<string, { loaded: number; total: number }>();
    const report = (name: string) => (loaded: number, total: number) => {
      files.set(name, { loaded, total });
      let l = 0;
      let t = 0;
      for (const f of files.values()) {
        l += f.loaded;
        t += f.total;
      }
      post({ type: 'progress', loaded: l, total: t });
    };
    const [json, model] = await Promise.all([fetchCached(piperConfigUrl(voice)), fetchCached(piperModelUrl(voice), report('model'))]);
    config = JSON.parse(new TextDecoder().decode(json)) as PiperConfig;
    sid = pickSpeakerId(config.speaker_id_map, voice.speaker);
    session = await ort.InferenceSession.create(new Uint8Array(model), { executionProviders: ['wasm'] });
    // Warm up. This also finds faults now, not in the exam.
    await synth(WARM_UP[voice.id] ?? 'Ready.', 1);
  }
  post({ type: 'ready', device: 'wasm' });
}

async function speak(id: number, text: string, speed: number) {
  current = id;
  for (const part of splitText(text)) {
    if (current !== id) return;
    // Run one model call at a time. ONNX sessions do not allow parallel runs.
    const job = lock.then(() => synth(part, speed));
    lock = job.catch(() => undefined);
    const { pcm, sampleRate } = await job;
    if (current !== id) return;
    post({ type: 'chunk', id, audio: pcm, sampleRate }, [pcm.buffer]);
  }
  post({ type: 'done', id });
}

ctx.onmessage = async (e: MessageEvent<TtsRequest | { type: 'cancel' }>) => {
  const msg = e.data;
  try {
    if (msg.type === 'load') await load(PIPER_VOICES[asPiperVoiceId(msg.voice) ?? 'en-in']);
    else if (msg.type === 'cancel') current = -1;
    else if (msg.type === 'speak') await speak(msg.id, msg.text, msg.speed);
  } catch (err) {
    post({ type: 'error', id: msg.type === 'speak' ? msg.id : undefined, message: String((err as Error)?.message ?? err) });
  }
};
