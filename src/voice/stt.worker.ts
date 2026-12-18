/// <reference lib="webworker" />
// Speech-to-text worker. It runs open-source Whisper in the browser.
// Audio does not leave the device.
import {
  pipeline,
  env,
  type AutomaticSpeechRecognitionPipeline,
} from '@huggingface/transformers';
import { isLocalModel, type SttRequest, type SttResponse, type SttModelId } from './types';
import { splitAtPauses, windowSeconds } from './windows';
import { collapseRepeats, coverageOk, degenerate, joinSentences, MAX_TOKENS, mergeShortPieces, speechSeconds, splitInHalf, splitSentences } from './pieces';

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
 * Run Whisper with explicit start tokens: [prompt] + start + language + transcribe + no-timestamps.
 * This works for every Whisper variant, also fine-tunes whose config has no language table.
 * The optional prompt gives context (the question, Indian names). It never goes into the output.
 */
async function decode(audio: Float32Array, lang: string, english: boolean, prompt?: string): Promise<{ text: string; truncated: boolean }> {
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
  const limit = MAX_TOKENS - prefix.length;
  const out = await a.model.generate({ inputs: input_features, decoder_input_ids: prefix, max_new_tokens: limit });
  const seq = out.tolist()[0].map(Number);
  const generated = seq.slice(prefix.length);
  // Reaching the token limit means the end of the piece is lost. The caller splits the piece.
  const truncated = generated.length >= limit - 1;
  // A piece that hits the token limit can end in half a character. Remove that half.
  return { text: a.tokenizer.decode(generated, { skip_special_tokens: true }).replace(/\uFFFD+$/u, ''), truncated };
}

type Piece = { text: string; unclear: boolean };

/**
 * Decode one piece so that no speech is lost. Order:
 * 1. Decode with the context prompt (when allowed), then with no prompt.
 * 2. When the text looks wrong, cut the piece in two at the quietest point. Decode each half the same way.
 * 3. A piece shorter than twice MIN_SPLIT_SEC is not cut. Keep the best text with loops removed. Mark it unclear.
 */
async function decodePiece(piece: Float32Array, lang: string, english: boolean, prompt: string | undefined): Promise<Piece> {
  const speech = speechSeconds(piece, 16000);
  const indic = lang !== 'en';
  let best = '';
  const tries: (string | undefined)[] = prompt ? [prompt, undefined] : [undefined];
  for (const p of tries) {
    let r: { text: string; truncated: boolean };
    try {
      r = await decode(piece, lang, english, p);
    } catch (e) {
      if (!p) throw e;
      console.warn('Prompted decode failed', e);
      continue;
    }
    const text = r.text.trim();
    if (!r.truncated && !degenerate(text) && coverageOk(text, speech, indic)) return { text, unclear: false };
    const kept = collapseRepeats(text);
    if (kept.length > best.length) best = kept;
  }
  const halves = splitInHalf(piece, 16000);
  if (halves.length > 1) {
    console.warn('Whisper output looked wrong; decoding two halves');
    const parts: string[] = [];
    let unclear = false;
    for (const h of halves) {
      const r = await decodePiece(h, lang, english, prompt && parts.length ? parts.join(' ').slice(-300) : prompt);
      if (r.text) parts.push(r.text);
      unclear ||= r.unclear;
    }
    return { text: parts.join(' '), unclear };
  }
  return { text: best, unclear: true };
}

/** A prompted text with this many words or fewer is decoded again with no prompt. */
const SHORT_TAKE_WORDS = 3;
const letters = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
/** The text is found, word for word, in the prompt: Whisper may have copied it. */
const inPrompt = (text: string, prompt: string) => letters(text).length > 0 && letters(prompt).includes(letters(text));

// Only the original OpenAI models were trained with text prompts. Fine-tunes can break with one.
const PROMPTABLE = /^onnx-community\/whisper-(large-v3-turbo|small|small\.en|base\.en)$/;

async function transcribe(id: number, audio: Float32Array, lang: string, prompt?: string) {
  if (!asr) throw new Error('Model is not loaded');
  const model = loadedKey.split('|')[0];
  const english = model.endsWith('.en');
  const t0 = performance.now();
  const usePrompt = prompt && PROMPTABLE.test(model) ? prompt : undefined;
  // Indian-language models write no full stops. Cut the take at its long silences, one sentence a piece,
  // so each sentence gets its mark. English Whisper writes its own marks: one sentence (the whole take).
  const sentences = lang === 'en' ? [audio] : splitSentences(audio, 16000);
  const texts: string[] = [];
  // Text so far, for the context prompt.
  const parts: string[] = [];
  let unclear = false;
  for (const sentence of sentences) {
    // Cut long audio at pauses. Indian scripts need short pieces, or Whisper stops before the speech ends.
    // A short piece joins its neighbour, so no audio is skipped.
    const pieces = mergeShortPieces(splitAtPauses(sentence, 16000, windowSeconds(lang === 'en')), 16000);
    const words: string[] = [];
    for (const piece of pieces) {
      // Skip a piece only when it has no speech energy at all.
      if (speechSeconds(piece, 16000) === 0) continue;
      const r = await decodePiece(piece, lang, english, usePrompt ? (parts.length === 0 ? usePrompt : parts.join(' ').slice(-300)) : undefined);
      if (r.text) {
        words.push(r.text);
        parts.push(r.text);
      }
      unclear ||= r.unclear;
    }
    texts.push(words.join(' '));
  }
  const text = joinSentences(texts, lang);
  // A short take is often a command ("remove that"). With the question and the last part as the prompt,
  // Whisper can copy from them instead ("x", "1 x"), also from near-silence ("x equals 4."). Decode it again
  // with no prompt, so the app can check both. English only: Indian languages need their script prompt.
  let alt: string | undefined;
  if (usePrompt && lang === 'en' && text.trim() && (text.trim().split(/\s+/).length <= SHORT_TAKE_WORDS || inPrompt(text, usePrompt))) {
    try {
      alt = (await decodePiece(audio, lang, english, undefined)).text;
    } catch (e) {
      console.warn('Decode with no prompt failed', e);
    }
  }
  post({ type: 'result', id, text, ms: Math.round(performance.now() - t0), ...(unclear ? { warnings: ['unclear-part' as const] } : {}), ...(alt !== undefined ? { alt } : {}) });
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
