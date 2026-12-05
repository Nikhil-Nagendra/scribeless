/// <reference lib="webworker" />
// Text-to-speech worker. It runs open-source Kokoro-82M in the browser.
import { KokoroTTS } from 'kokoro-js';
import { env } from '@huggingface/transformers';
import type { TtsRequest, TtsResponse } from './types';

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

function post(msg: TtsResponse, transfer: Transferable[] = []) {
  ctx.postMessage(msg, transfer);
}

async function load(preferGpu: boolean) {
  if (tts) return;
  // On a GPU, use the full model (fast). On the processor, use the small 8-bit model (about 90 MB).
  // 'gpu' in navigator is true also when no graphics adapter exists. Ask for an adapter.
  let device: 'webgpu' | 'wasm' = 'wasm';
  if (preferGpu) {
    const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
    if (gpu && (await gpu.requestAdapter().catch(() => null))) device = 'webgpu';
  }
  const files = new Map<string, { loaded: number; total: number }>();
  tts = await KokoroTTS.from_pretrained(MODEL, {
    dtype: device === 'webgpu' ? 'fp32' : 'q8',
    device,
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
  // Warm up. The first run compiles GPU shaders and is slow.
  await tts.generate('Ready.', { voice: 'af_heart' as never });
  post({ type: 'ready', device });
}

// Split text into short parts. Short parts start to play sooner.
function splitText(text: string): string[] {
  const parts = text.match(/[^.!?;:\n]+[.!?;:]*|\n+/g) ?? [text];
  const out: string[] = [];
  for (const p of parts) {
    const t = p.trim();
    if (!t) continue;
    // Kokoro limits input length. Split long parts at commas.
    if (t.length > 220) {
      let buf = '';
      for (const w of t.split(/(?<=,)\s+|\s+/)) {
        if ((buf + ' ' + w).length > 200) {
          out.push(buf.trim());
          buf = w;
        } else buf += ' ' + w;
      }
      if (buf.trim()) out.push(buf.trim());
    } else out.push(t);
  }
  return out;
}

async function speak(id: number, text: string, voice: string, speed: number) {
  if (!tts) throw new Error('Voice model is not loaded');
  current = id;
  for (const part of splitText(text)) {
    if (current !== id) return;
    // Run one model call at a time. ONNX sessions do not allow parallel runs.
    const engine = tts;
    const job = lock.then(() => engine.generate(part, { voice: voice as never, speed }));
    lock = job.then(() => undefined, () => undefined);
    const audio = await job;
    if (current !== id) return;
    const pcm = audio.audio as Float32Array;
    post({ type: 'chunk', id, audio: pcm, sampleRate: audio.sampling_rate }, [pcm.buffer]);
  }
  post({ type: 'done', id });
}

ctx.onmessage = async (e: MessageEvent<TtsRequest | { type: 'cancel' }>) => {
  const msg = e.data;
  try {
    if (msg.type === 'load') await load(msg.preferGpu);
    else if (msg.type === 'cancel') current = -1;
    else if (msg.type === 'speak') await speak(msg.id, msg.text, msg.voice, msg.speed);
  } catch (err) {
    post({ type: 'error', id: msg.type === 'speak' ? msg.id : undefined, message: String((err as Error)?.message ?? err) });
  }
};
