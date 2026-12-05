/// <reference lib="webworker" />
// Speech-to-text worker. It runs open-source Whisper in the browser.
// Audio does not leave the device.
import {
  pipeline,
  env,
  LogitsProcessor,
  type AutomaticSpeechRecognitionPipeline,
  type Tensor,
} from '@huggingface/transformers';
import { isLocalModel, type SttRequest, type SttResponse, type SttModelId } from './types';
import { cutPieces, joinPieces, padPiece, windowSeconds } from './windows';
import { digitStep, isDigitToken, numberAdded, skipSuspected } from './numbers';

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

type Device = 'webgpu' | 'wasm';
type Plan = { device: Device | Record<string, Device>; dtype: Record<string, string> };
const mainDevice = (p: Plan): Device => (typeof p.device === 'string' ? p.device : p.device.encoder_model);

// Pick number formats per model. Bigger formats are more accurate but download more.
function plans(model: SttModelId, gpu: { ok: boolean; f16: boolean }, preferGpu: boolean): Plan[] {
  // This site serves only one format of its own models: full-precision encoder, 8-bit decoder.
  // It is fast enough on the processor (Telugu base: under 1 s per answer).
  if (isLocalModel(model)) {
    const cpu: Plan = { device: 'wasm', dtype: { encoder_model: 'fp32', decoder_model_merged: 'q8' } };
    // Tested: the 8-bit decoder is slow on WebGPU (4 s per answer). Encoder on the GPU, decoder on the processor.
    return preferGpu && gpu.ok ? [{ device: { encoder_model: 'webgpu', decoder_model_merged: 'wasm' }, dtype: cpu.dtype }, cpu] : [cpu];
  }
  const wasm: Plan = {
    device: 'wasm',
    dtype: model.includes('base') ? { encoder_model: 'fp32', decoder_model_merged: 'q8' } : { encoder_model: 'q8', decoder_model_merged: 'q8' },
  };
  if (!preferGpu || !gpu.ok) return [wasm];
  const out: Plan[] = [];
  if (model.includes('medium')) {
    out.push({ device: 'webgpu', dtype: { encoder_model: 'fp16', decoder_model_merged: 'q4' } });
    return out;
  }
  if (model.includes('large')) {
    if (gpu.f16) out.push({ device: 'webgpu', dtype: { encoder_model: 'q4f16', decoder_model_merged: 'q4f16' } });
    out.push({ device: 'webgpu', dtype: { encoder_model: 'q4', decoder_model_merged: 'q4' } });
  } else {
    // Fine-tunes give garbage with a half-precision encoder on WebGPU. Use full precision for them.
    const fineTune = !model.startsWith('onnx-community/whisper-small') && !model.startsWith('onnx-community/whisper-base');
    if (gpu.f16 && !fineTune) out.push({ device: 'webgpu', dtype: { encoder_model: 'fp16', decoder_model_merged: model.includes('small') ? 'q4' : 'fp16' } });
    out.push({ device: 'webgpu', dtype: { encoder_model: 'fp32', decoder_model_merged: model.includes('small') ? 'q4' : 'fp32' } });
  }
  // The large model is too slow on the processor. Other models can fall back to it.
  if (!model.includes('large')) out.push(wasm);
  return out;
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
 * Watches decoding for numbers the model skipped (see numbers.ts). It records word starts where
 * digit tokens had a high share but lost. With `forceAt` set, it allows only digit tokens at that step.
 */
class DigitWatch extends LogitsProcessor {
  found: number[] = [];
  digit: Uint8Array;
  start: number;
  forceAt: number;
  constructor(digit: Uint8Array, start: number, forceAt = -1) {
    super();
    this.digit = digit;
    this.start = start;
    this.forceAt = forceAt;
  }
  _call(ids: bigint[][], logits: Tensor): Tensor {
    const row = ids[0];
    const step = row.length - this.start;
    const data = logits.data as Float32Array;
    if (step === this.forceAt) {
      for (let i = 0; i < data.length; i++) if (!this.digit[i]) data[i] = -Infinity;
    } else if (skipSuspected(digitStep(data, this.digit), this.digit, Number(row[row.length - 1]))) {
      this.found.push(step);
    }
    return logits;
  }
}

let digitTable: { key: string; digit: Uint8Array } | null = null;
function digitTokens(a: Asr): Uint8Array {
  if (digitTable?.key === loadedKey) return digitTable.digit;
  const ids = [...a.tokenizer.model.tokens_to_ids.values()];
  const digit = new Uint8Array(Math.max(...ids) + 1);
  for (const i of ids) if (isDigitToken(a.tokenizer.decode([i]))) digit[i] = 1;
  digitTable = { key: loadedKey, digit };
  return digit;
}

/**
 * Run Whisper with explicit start tokens: [prompt] + start + language + transcribe + no-timestamps.
 * This works for every Whisper variant, also fine-tunes whose config has no language table.
 * The optional prompt gives context (the question, Indian names). It never goes into the output.
 * With `rescueNumbers`, numbers the model skipped are found and added back (see numbers.ts).
 */
async function decode(audio: Float32Array, lang: string, english: boolean, prompt?: string, rescueNumbers = false): Promise<string> {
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
  const run = async (watch?: DigitWatch) => {
    const out = await a.model.generate({ inputs: input_features, decoder_input_ids: prefix, max_new_tokens: 444 - prefix.length, logits_processor: watch ? [watch] : undefined });
    const seq = out.tolist()[0].map(Number);
    // A piece that hits the token limit can end in half a character. Remove that half.
    return a.tokenizer.decode(seq.slice(prefix.length), { skip_special_tokens: true }).replace(/\uFFFD+$/u, '');
  };
  if (!rescueNumbers) return run();
  const digit = digitTokens(a);
  const watch = new DigitWatch(digit, prefix.length);
  let text = await run(watch);
  let todo = watch.found;
  // At most three extra decodes per piece, so a long answer stays fast.
  for (let tries = 0; tries < 3 && todo.length; tries++) {
    const at = todo[0];
    const forced = new DigitWatch(digit, prefix.length, at);
    const withDigits = await run(forced);
    if (numberAdded(text, withDigits)) {
      console.info('Added a number the model skipped:', withDigits);
      text = withDigits;
      todo = forced.found.filter((s) => s > at);
    } else {
      todo = todo.slice(1);
    }
  }
  return text;
}

/** Whisper can fall into a loop ("ददददद...") or cut a character in half. Detect that. */
function degenerate(text: string): boolean {
  return /\uFFFD/.test(text) || /(.)\1{7,}/u.test(text) || /(\S+(?:\s+\S+){0,3})(?:\s+\1){3,}/u.test(text);
}

// Only the original OpenAI models were trained with text prompts. Fine-tunes can break with one.
const PROMPTABLE = /^onnx-community\/whisper-(large-v3-turbo|small|small\.en|base\.en)$/;

async function transcribe(id: number, audio: Float32Array, lang: string, prompt?: string) {
  if (!asr) throw new Error('Model is not loaded');
  const model = loadedKey.split('|')[0];
  const english = model.endsWith('.en');
  const t0 = performance.now();
  const usePrompt = prompt && PROMPTABLE.test(model) ? prompt : undefined;
  // The Hindi fine-tune sometimes skips a number said inside a sentence. Add those back (see numbers.ts).
  const rescueNumbers = lang === 'hi' && !usePrompt;
  // Cut long audio at pauses. Indian scripts need short pieces, or Whisper stops before the speech ends.
  const parts: { text: string; overlap: boolean }[] = [];
  const pieces = cutPieces(audio, 16000, windowSeconds(lang === 'en'));
  for (const [n, piece] of pieces.entries()) {
    if (piece.audio.length < 16000 * 0.3) continue;
    // Only cut pieces get soft edges. One whole answer is decoded as it was recorded.
    const sound = pieces.length > 1 ? padPiece(piece.audio, 16000) : piece.audio;
    let text = '';
    if (usePrompt) {
      try {
        text = await decode(sound, lang, english, n === 0 ? usePrompt : joinPieces(parts).slice(-300));
      } catch (e) {
        console.warn('Prompted decode failed', e);
      }
      if (degenerate(text)) text = '';
    }
    if (!text) {
      text = await decode(sound, lang, english, undefined, rescueNumbers);
      if (degenerate(text)) {
        console.warn('Whisper output looked broken; dropped:', text.slice(0, 80));
        text = '';
      }
    }
    parts.push({ text: text.trim(), overlap: piece.overlap });
  }
  post({ type: 'result', id, text: joinPieces(parts), ms: Math.round(performance.now() - t0) });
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
