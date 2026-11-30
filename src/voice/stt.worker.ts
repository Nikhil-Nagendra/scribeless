/// <reference lib="webworker" />
// Speech-to-text worker. It runs open-source Whisper in the browser.
// Audio does not leave the device.
import {
  pipeline,
  env,
  type AutomaticSpeechRecognitionPipeline,
} from '@huggingface/transformers';
import type { SttRequest, SttResponse, SttModelId } from './types';

env.allowLocalModels = false;
env.useBrowserCache = true;
// Load ONNX Runtime from this site, not from a CDN.
// (The Vite dev server blocks imports from public/, so dev mode keeps the default CDN.)
if (env.backends.onnx.wasm && !import.meta.env.DEV) env.backends.onnx.wasm.wasmPaths = `${import.meta.env.BASE_URL}ort/`;
// Use one thread. Bundled ONNX Runtime threads do not start inside a module worker (they hang).
// The GPU does the heavy work when it is available.
if (env.backends.onnx.wasm) env.backends.onnx.wasm.numThreads = 1;

const ctx = self as unknown as DedicatedWorkerGlobalScope;
let asr: AutomaticSpeechRecognitionPipeline | null = null;
let loadedKey = '';

function post(msg: SttResponse) {
  ctx.postMessage(msg);
}

async function hasWebGpu(): Promise<{ ok: boolean; f16: boolean }> {
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<{ features: Set<string> } | null> } }).gpu;
  if (!gpu) return { ok: false, f16: false };
  try {
    const adapter = await gpu.requestAdapter();
    if (!adapter) return { ok: false, f16: false };
    return { ok: true, f16: adapter.features.has('shader-f16') };
  } catch {
    return { ok: false, f16: false };
  }
}

type Plan = { device: 'webgpu' | 'wasm'; dtype: Record<string, string> };

// Pick number formats per model. Bigger formats are more accurate but download more.
function plans(model: SttModelId, gpu: { ok: boolean; f16: boolean }, preferGpu: boolean): Plan[] {
  const wasm: Plan = {
    device: 'wasm',
    dtype: model.includes('base') ? { encoder_model: 'fp32', decoder_model_merged: 'q8' } : { encoder_model: 'q8', decoder_model_merged: 'q8' },
  };
  if (!preferGpu || !gpu.ok) return [wasm];
  const out: Plan[] = [];
  if (model.includes('large')) {
    if (gpu.f16) out.push({ device: 'webgpu', dtype: { encoder_model: 'q4f16', decoder_model_merged: 'q4f16' } });
    out.push({ device: 'webgpu', dtype: { encoder_model: 'q4', decoder_model_merged: 'q4' } });
  } else {
    if (gpu.f16) out.push({ device: 'webgpu', dtype: { encoder_model: 'fp16', decoder_model_merged: model.includes('small') ? 'q4' : 'fp16' } });
    out.push({ device: 'webgpu', dtype: { encoder_model: 'fp32', decoder_model_merged: model.includes('small') ? 'q4' : 'fp32' } });
  }
  // The large model is too slow on the processor. Other models can fall back to it.
  if (!model.includes('large')) out.push(wasm);
  return out;
}

async function tryLoad(model: SttModelId, plan: Plan) {
  const files = new Map<string, { loaded: number; total: number }>();
  const make = pipeline as unknown as (task: string, model: string, opts: unknown) => Promise<AutomaticSpeechRecognitionPipeline>;
  const p = await make('automatic-speech-recognition', model, {
    device: plan.device,
    dtype: plan.dtype,
    progress_callback: (x: { status: string; file?: string; loaded?: number; total?: number }) => {
      if (x.status === 'progress' && x.file) {
        files.set(x.file, { loaded: x.loaded ?? 0, total: x.total ?? 0 });
        let loaded = 0;
        let total = 0;
        for (const f of files.values()) {
          loaded += f.loaded;
          total += f.total;
        }
        post({ type: 'progress', loaded, total });
      }
    },
  });
  try {
    // Warm up. The first run compiles GPU shaders and is slow. It also finds GPU faults now, not in the exam.
    await p(new Float32Array(16000), {});
  } catch (e) {
    await p.dispose().catch(() => undefined);
    throw e;
  }
  return p;
}

async function load(model: SttModelId, preferGpu: boolean) {
  const gpu = await hasWebGpu();
  const list = plans(model, gpu, preferGpu);
  let lastErr: unknown = null;
  for (const plan of list) {
    const key = `${model}|${plan.device}|${JSON.stringify(plan.dtype)}`;
    if (asr && loadedKey === key) {
      post({ type: 'ready', model, device: plan.device });
      return;
    }
    if (asr) {
      await asr.dispose().catch(() => undefined);
      asr = null;
      loadedKey = '';
    }
    try {
      asr = await tryLoad(model, plan);
      loadedKey = key;
      post({ type: 'ready', model, device: plan.device });
      return;
    } catch (e) {
      lastErr = e;
      console.warn('Speech model failed with', plan, e);
    }
  }
  throw new Error(`The speech model did not load (${String((lastErr as Error)?.message ?? lastErr)}). Try Whisper base, or turn off the graphics card option.`);
}

async function transcribe(id: number, audio: Float32Array, english: boolean) {
  if (!asr) throw new Error('Model is not loaded');
  const t0 = performance.now();
  const seconds = audio.length / 16000;
  const opts: Record<string, unknown> = {};
  if (seconds > 28) {
    opts.chunk_length_s = 30;
    opts.stride_length_s = 5;
  }
  if (!english) {
    opts.language = 'en';
    opts.task = 'transcribe';
  }
  const out = await asr(audio, opts);
  const text = (Array.isArray(out) ? out.map((o) => o.text).join(' ') : out.text).trim();
  post({ type: 'result', id, text, ms: Math.round(performance.now() - t0) });
}

ctx.onmessage = async (e: MessageEvent<SttRequest>) => {
  const msg = e.data;
  try {
    if (msg.type === 'load') await load(msg.model, msg.preferGpu);
    else if (msg.type === 'transcribe') await transcribe(msg.id, msg.audio, msg.model.endsWith('.en'));
  } catch (err) {
    post({ type: 'error', id: msg.type === 'transcribe' ? msg.id : undefined, message: String((err as Error)?.message ?? err) });
  }
};
