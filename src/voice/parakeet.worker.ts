/// <reference lib="webworker" />
// Speech-to-text worker for NVIDIA Parakeet TDT 0.6B v2 (English only). It runs in the browser on the processor.
// Audio does not leave the device. It uses the same messages as stt.worker.ts.
import * as ort from 'onnxruntime-web';
import type { SttRequest, SttResponse, SttModelId } from './types';
import { fetchCached } from './fetch-cached';
import { splitAtPauses, windowSeconds } from './windows';
import { mergeShortPieces, speechSeconds, splitInHalf } from './pieces';
import { createParakeet, PARAKEET_FILES, PARAKEET_REPO, PARAKEET_SIZES, type Parakeet } from './parakeet-model';

// Run ONNX Runtime from this site, not from a CDN. (The Vite dev server blocks imports from public/, so dev keeps the CDN.)
if (!import.meta.env.DEV) ort.env.wasm.wasmPaths = `${import.meta.env.BASE_URL}ort/`;
// One thread. More threads need a page with cross-origin isolation, and threads hang inside a module worker.
ort.env.wasm.numThreads = 1;

const CACHE = 'parakeet-models';
const ctx = self as unknown as DedicatedWorkerGlobalScope;
const post = (m: SttResponse) => ctx.postMessage(m);

let model: Parakeet | null = null;
let modelId: SttModelId = '';

async function load(id: SttModelId) {
  if (model && modelId === id) {
    post({ type: 'ready', model: id, device: 'wasm' });
    return;
  }
  const done: Record<string, number> = {};
  const report = (key: string) => (loaded: number) => {
    done[key] = loaded;
    const sum = Object.values(done).reduce((a, b) => a + b, 0);
    post({ type: 'progress', loaded: sum, total: Object.values(PARAKEET_SIZES).reduce((a, b) => a + b, 0) });
  };
  const get = (k: keyof typeof PARAKEET_FILES) => fetchCached(CACHE, PARAKEET_REPO + PARAKEET_FILES[k], report(k));
  // The big encoder file goes first and alone, so the browser holds one copy of it at a time.
  const encoder = await get('encoder');
  const [preprocessor, decoder, vocab] = await Promise.all([get('preprocessor'), get('decoder'), get('vocab')]);
  if (model) await model.dispose().catch(() => undefined);
  model = await createParakeet(ort, { preprocessor, encoder, decoder, vocab: new TextDecoder().decode(vocab) });
  // Warm up. This finds faults now, not in the exam.
  await model.transcribe(new Float32Array(16000));
  modelId = id;
  post({ type: 'ready', model: id, device: 'wasm' });
}

/** Decode one piece. Empty text from a piece that has speech: try again with two halves. */
async function decodePiece(piece: Float32Array): Promise<{ text: string; unclear: boolean }> {
  const m = model as Parakeet;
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
