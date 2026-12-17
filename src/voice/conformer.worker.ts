/// <reference lib="webworker" />
// Speech-to-text worker for AI4Bharat IndicConformer (Hindi, Kannada, Tamil, Telugu). It runs in the browser on the processor.
// Audio does not leave the device. It uses the same messages as stt.worker.ts.
import * as ort from 'onnxruntime-web';
import type { SttRequest, SttResponse, SttModelId } from './types';
import { conformerLang } from './types';
import { fetchCached } from './fetch-cached';
import { splitAtPauses, windowSeconds } from './windows';
import { mergeShortPieces, speechSeconds, splitInHalf } from './pieces';
import {
  CONFORMER_PREPROCESSOR,
  CONFORMER_REPO,
  CONFORMER_SIZES,
  CONFORMER_VOCAB,
  conformerModelFile,
  createConformer,
  type Conformer,
} from './conformer-model';

// Run ONNX Runtime from this site, not from a CDN. (The Vite dev server blocks imports from public/, so dev keeps the CDN.)
if (!import.meta.env.DEV) ort.env.wasm.wasmPaths = `${import.meta.env.BASE_URL}ort/`;
// One thread. More threads need a page with cross-origin isolation, and threads hang inside a module worker.
ort.env.wasm.numThreads = 1;

const CACHE = 'conformer-models';
const ctx = self as unknown as DedicatedWorkerGlobalScope;
const post = (m: SttResponse) => ctx.postMessage(m);

let model: Conformer | null = null;
let modelId: SttModelId = '';

async function load(id: SttModelId) {
  if (model && modelId === id) {
    post({ type: 'ready', model: id, device: 'wasm' });
    return;
  }
  const lang = conformerLang(id);
  if (!lang) throw new Error('Not an IndicConformer model: ' + id);
  const done: Record<string, number> = {};
  const total = CONFORMER_SIZES.preprocessor + CONFORMER_SIZES.vocab + CONFORMER_SIZES.model[lang];
  const report = (key: string) => (loaded: number) => {
    done[key] = loaded;
    post({ type: 'progress', loaded: Object.values(done).reduce((a, b) => a + b, 0), total });
  };
  // The big model file goes first and alone, so the browser holds one copy of it at a time.
  const big = await fetchCached(CACHE, CONFORMER_REPO + conformerModelFile(lang), report('model'));
  const [preprocessor, vocab] = await Promise.all([
    fetchCached(CACHE, `${import.meta.env.BASE_URL}${CONFORMER_PREPROCESSOR}`, report('preprocessor')),
    fetchCached(CACHE, CONFORMER_REPO + CONFORMER_VOCAB, report('vocab')),
  ]);
  if (model) await model.dispose().catch(() => undefined);
  model = await createConformer(ort, { preprocessor, model: big, vocab: new TextDecoder().decode(vocab) });
  // Warm up. This finds faults now, not in the exam.
  await model.transcribe(new Float32Array(16000));
  modelId = id;
  post({ type: 'ready', model: id, device: 'wasm' });
}

/** Decode one piece. Empty text from a piece that has speech: try again with two halves. */
async function decodePiece(piece: Float32Array): Promise<{ text: string; unclear: boolean }> {
  const m = model as Conformer;
  if (speechSeconds(piece, 16000) === 0) return { text: '', unclear: false };
  const text = (await m.transcribe(piece)).trim();
  if (text) return { text, unclear: false };
  const halves = splitInHalf(piece, 16000);
  if (halves.length < 2) return { text: '', unclear: true };
  const parts: string[] = [];
  let unclear = false;
  for (const h of halves) {
    // A half with speech must give text. A silent half gives none, and that is fine.
    const t = speechSeconds(h, 16000) === 0 ? '' : (await m.transcribe(h)).trim();
    if (t) parts.push(t);
    else if (speechSeconds(h, 16000) > 0) unclear = true;
  }
  return { text: parts.join(' '), unclear: unclear || parts.length === 0 };
}

async function transcribe(id: number, audio: Float32Array) {
  if (!model) throw new Error('Model is not loaded');
  const t0 = performance.now();
  const pieces = mergeShortPieces(splitAtPauses(audio, 16000, windowSeconds(true)), 16000);
  const parts: string[] = [];
  let unclear = false;
  for (const piece of pieces) {
    const r = await decodePiece(piece);
    if (r.text) parts.push(r.text);
    unclear ||= r.unclear;
  }
  post({ type: 'result', id, text: parts.join(' ').trim(), ms: Math.round(performance.now() - t0), ...(unclear ? { warnings: ['unclear-part' as const] } : {}) });
}

ctx.onmessage = async (e: MessageEvent<SttRequest>) => {
  const msg = e.data;
  try {
    if (msg.type === 'load') await load(msg.model);
    else if (msg.type === 'transcribe') await transcribe(msg.id, msg.audio);
  } catch (err) {
    post({ type: 'error', id: msg.type === 'transcribe' ? msg.id : undefined, message: String((err as Error)?.message ?? err) });
  }
};
