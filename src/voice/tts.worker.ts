/// <reference lib="webworker" />
// Text-to-speech worker. It runs open-source Kokoro-82M in the browser.
import { KokoroTTS } from 'kokoro-js';
import { env } from '@huggingface/transformers';
import type { TtsRequest, TtsResponse } from './types';
import { AudioCache, splitSpeech } from './tts-text';

// Load ONNX Runtime from this site, not from a CDN.
env.allowLocalModels = false;
// (The Vite dev server blocks imports from public/, so dev mode keeps the default CDN.)
if (env.backends.onnx.wasm && !import.meta.env.DEV) env.backends.onnx.wasm.wasmPaths = `${import.meta.env.BASE_URL}ort/`;
// Use one thread. Bundled ONNX Runtime threads hang inside a module worker.
if (env.backends.onnx.wasm) env.backends.onnx.wasm.numThreads = 1;

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const MODEL = 'onnx-community/Kokoro-82M-v1.0-ONNX';
let tts: KokoroTTS | null = null;
let current = 0;
let lock: Promise<void> = Promise.resolve();
const cache = new AudioCache();

function post(msg: TtsResponse, transfer: Transferable[] = []) {
  ctx.postMessage(msg, transfer);
}

// Voices that kokoro-js does not list, for example hf_alpha (Hindi, female). Their style files are in the model
// repository (voices/hf_alpha.bin). kokoro-js loads a voice file by any name. It only checks the name in generate().
// The check below accepts these names and returns "b" (British English phonemes), so English text works.
const EXTRA_VOICE = /^h[fm]_/;
const warm = new Set<string>();
let deviceUsed: 'webgpu' | 'wasm' = 'wasm';

async function load(preferGpu: boolean, voice = 'af_heart') {
  if (!tts) await loadModel(preferGpu);
  // Warm up. The first run compiles GPU shaders and is slow. It also saves the voice file for offline use.
  if (!warm.has(voice)) {
    await tts!.generate('Ready.', { voice: voice as never });
    warm.add(voice);
  }
  post({ type: 'ready', device: deviceUsed });
}

// A real adapter check. Having navigator.gpu is not enough: the driver can be missing.
async function hasWebGpu(): Promise<boolean> {
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown | null> } }).gpu;
  if (!gpu) return false;
  try {
    return !!(await gpu.requestAdapter());
  } catch {
    return false;
  }
}

async function loadModel(preferGpu: boolean) {
  // On a GPU, use the full model (fast). On the processor, use the small 8-bit model (about 90 MB).
  let device: 'webgpu' | 'wasm' = preferGpu && (await hasWebGpu()) ? 'webgpu' : 'wasm';
  const files = new Map<string, { loaded: number; total: number }>();
  const open = (d: 'webgpu' | 'wasm') =>
    KokoroTTS.from_pretrained(MODEL, {
      dtype: d === 'webgpu' ? 'fp32' : 'q8',
      device: d,
      progress_callback: (p: { status: string; file?: string; loaded?: number; total?: number }) => {
        if (p.status === 'progress' && p.file) {
          files.set(p.file, { loaded: p.loaded ?? 0, total: p.total ?? 0 });
          let loaded = 0;
          let total = 0;
          for (const f of files.values()) {
            loaded += f.loaded;
            total += f.total;
          }
          post({ type: 'progress', loaded, total });
        }
      },
    } as never);
  try {
    tts = await open(device);
  } catch (err) {
    if (device !== 'webgpu') throw err;
    // The graphics card failed to load the model. Try once more on the processor.
    device = 'wasm';
    files.clear();
    tts = await open(device);
  }
  const check = (tts as unknown as { _validate_voice(v: string): string })._validate_voice.bind(tts);
  (tts as unknown as { _validate_voice(v: string): string })._validate_voice = (v) => (EXTRA_VOICE.test(v) ? 'b' : check(v));
  deviceUsed = device;
}

async function speak(id: number, text: string, voice: string, speed: number) {
  if (!tts) throw new Error('Voice model is not loaded');
  current = id;
  for (const { text: part, pause } of splitSpeech(text)) {
    if (current !== id) return;
    const key = `${voice}|${speed}|${part}`;
    const hit = cache.get(key);
    if (hit) {
      post({ type: 'chunk', id, audio: hit.pcm, sampleRate: hit.rate, pause }, [hit.pcm.buffer]);
      continue;
    }
    // Run one model call at a time. ONNX sessions do not allow parallel runs.
    const engine = tts;
    const job = lock.then(() => engine.generate(part, { voice: voice as never, speed }));
    lock = job.then(() => undefined, () => undefined);
    const audio = await job;
    if (current !== id) return;
    const pcm = audio.audio as Float32Array;
    // Some voices peak above 1. The sound card would clip them, so scale those down.
    let peak = 0;
    for (const v of pcm) peak = Math.max(peak, Math.abs(v));
    if (peak > 0.98) for (let i = 0; i < pcm.length; i++) pcm[i] *= 0.98 / peak;
    cache.set(key, pcm, audio.sampling_rate);
    post({ type: 'chunk', id, audio: pcm, sampleRate: audio.sampling_rate, pause }, [pcm.buffer]);
  }
  post({ type: 'done', id });
}

ctx.onmessage = async (e: MessageEvent<TtsRequest | { type: 'cancel' }>) => {
  const msg = e.data;
  try {
    if (msg.type === 'load') await load(msg.preferGpu, msg.voice);
    else if (msg.type === 'cancel') current = -1;
    else if (msg.type === 'speak') await speak(msg.id, msg.text, msg.voice, msg.speed);
  } catch (err) {
    post({ type: 'error', id: msg.type === 'speak' ? msg.id : undefined, message: String((err as Error)?.message ?? err) });
  }
};
