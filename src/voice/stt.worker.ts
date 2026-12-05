/// <reference lib="webworker" />
// Speech-to-text worker. It runs open-source Whisper in the browser.
// Audio does not leave the device.
import {
  pipeline,
  env,
  type AutomaticSpeechRecognitionPipeline,
} from '@huggingface/transformers';
import { isLocalModel, type SttRequest, type SttResponse, type SttModelId } from './types';
import { degenerate, mainDevice, plans, salvage, type Plan } from './sttplan';
import { splitAtPauses, windowSeconds } from './windows';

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

async function tryLoad(model: SttModelId, plan: Plan) {
  const files = new Map<string, { loaded: number; total: number }>();
  // Models with the "scribeless/" prefix come from this site (public/models). All others come from Hugging Face.
  const local = isLocalModel(model);
  env.allowLocalModels = local;
  env.allowRemoteModels = !local;
  env.localModelPath = `${import.meta.env.BASE_URL}models/`;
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
    const key = `${model}|${JSON.stringify(plan.device)}|${JSON.stringify(plan.dtype)}`;
    if (asr && loadedKey === key) {
      post({ type: 'ready', model, device: mainDevice(plan) });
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
      post({ type: 'ready', model, device: mainDevice(plan) });
      return;
    } catch (e) {
      lastErr = e;
      console.warn('Speech model failed with', plan, e);
    }
  }
  throw new Error(`The speech model did not load (${String((lastErr as Error)?.message ?? lastErr)}). Try Whisper base, or turn off the graphics card option.`);
}

type Tok = { encode(t: string, o?: unknown): number[]; decode(ids: number[], o?: unknown): string; model: { tokens_to_ids: Map<string, number> } };
type Asr = AutomaticSpeechRecognitionPipeline & {
  tokenizer: Tok;
  processor: (a: Float32Array) => Promise<{ input_features: unknown }>;
  model: { generate(o: unknown): Promise<{ tolist(): number[][] }> };
};

/**
 * Run Whisper with explicit start tokens: [prompt] + start + language + transcribe + no-timestamps.
 * This works for every Whisper variant, also fine-tunes whose config has no language table.
 * The optional prompt gives context (the question, Indian names). It never goes into the output.
 */
async function decode(audio: Float32Array, lang: string, english: boolean, prompt?: string): Promise<string> {
  const a = asr as unknown as Asr;
  const id = (t: string) => a.tokenizer.model.tokens_to_ids.get(t);
  const sot = id('<|startoftranscript|>');
  const nots = id('<|notimestamps|>');
  if (sot === undefined || nots === undefined) throw new Error('no start tokens');
  const init = english ? [sot, nots] : [sot, id(`<|${lang}|>`), id('<|transcribe|>'), nots];
  if (init.some((x) => x === undefined)) throw new Error(`no token for language ${lang}`);
  let prefix = init as number[];
  const sop = id('<|startofprev|>');
  if (prompt && sop !== undefined) prefix = [sop, ...a.tokenizer.encode(' ' + prompt.trim(), { add_special_tokens: false }).slice(-200), ...prefix];
  const { input_features } = await a.processor(audio);
  const out = await a.model.generate({ inputs: input_features, decoder_input_ids: prefix, max_new_tokens: 444 - prefix.length });
  const seq = out.tolist()[0].map(Number);
  // A piece that hits the token limit can end in half a character. Remove that half.
  return a.tokenizer.decode(seq.slice(prefix.length), { skip_special_tokens: true }).replace(/\uFFFD+$/u, '');
}

// Only the original OpenAI models were trained with text prompts. Fine-tunes can break with one.
const PROMPTABLE = /^onnx-community\/whisper-(large-v3-turbo|small|small\.en|base\.en)$/;

async function transcribe(id: number, audio: Float32Array, lang: string, prompt?: string) {
  if (!asr) throw new Error('Model is not loaded');
  const model = loadedKey.split('|')[0];
  const english = model.endsWith('.en');
  const t0 = performance.now();
  const usePrompt = prompt && PROMPTABLE.test(model) ? prompt : undefined;
  // Cut long audio at pauses. Indian scripts need short pieces, or Whisper stops before the speech ends.
  const parts: string[] = [];
  const pieces = splitAtPauses(audio, 16000, windowSeconds(lang === 'en'));
  for (const [n, piece] of pieces.entries()) {
    if (piece.length < 16000 * 0.3) continue;
    let text = '';
    if (usePrompt) {
      try {
        text = await decode(piece, lang, english, n === 0 ? usePrompt : parts.join(' ').slice(-300));
      } catch (e) {
        console.warn('Prompted decode failed', e);
      }
      if (degenerate(text)) text = '';
    }
    if (!text) {
      text = await decode(piece, lang, english);
      if (degenerate(text)) {
        // Keep the words before the loop. Dropping the whole piece lost real answers ("100000000").
        const kept = salvage(text);
        console.warn('Whisper output looked broken; kept:', kept.slice(0, 80), 'from:', text.slice(0, 80));
        text = kept;
      }
    }
    if (text.trim()) parts.push(text.trim());
  }
  post({ type: 'result', id, text: parts.join(' ').trim(), ms: Math.round(performance.now() - t0) });
}

ctx.onmessage = async (e: MessageEvent<SttRequest>) => {
  const msg = e.data;
  try {
    if (msg.type === 'load') await load(msg.model, msg.preferGpu);
    else if (msg.type === 'transcribe') await transcribe(msg.id, msg.audio, msg.lang, msg.prompt);
  } catch (err) {
    post({ type: 'error', id: msg.type === 'transcribe' ? msg.id : undefined, message: String((err as Error)?.message ?? err) });
  }
};
