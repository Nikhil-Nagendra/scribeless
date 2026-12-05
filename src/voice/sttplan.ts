// Pure parts of the speech-to-text worker. They are here, not in stt.worker.ts, so tests can import them.
import { isLocalModel, type SttModelId } from './types';

export type Device = 'webgpu' | 'wasm';
export type Plan = { device: Device | Record<string, Device>; dtype: Record<string, string> };
export const mainDevice = (p: Plan): Device => (typeof p.device === 'string' ? p.device : p.device.encoder_model);

/** Pick number formats per model, best first. Bigger formats are more accurate but download more. Pure; tested. */
export function plans(model: SttModelId, gpu: { ok: boolean; f16: boolean }, preferGpu: boolean): Plan[] {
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

// A Whisper loop repeats the same letter or the same short phrase until the token limit.
// The limits are high, because students also repeat: "100000000", "no no no no", "x x x x".
// 12 or more of the same letter (digits and dots do not count).
const LETTER_LOOP = /([\p{L}\p{M}])\1{11,}/u;
// The same 1 to 4 words, 8 or more times in a row.
const PHRASE_LOOP = /(\S+(?:\s+\S+){0,3})(?:\s+\1){7,}/u;

/** True when Whisper output looks broken: a loop, or a character cut in half. Pure; tested. */
export function degenerate(text: string): boolean {
  return /�/.test(text) || LETTER_LOOP.test(text) || PHRASE_LOOP.test(text);
}

/**
 * Keep the real words from broken output. The words before a loop are usually what the student said,
 * so keep them and one copy of the loop. Remove half characters. Pure; tested.
 */
export function salvage(text: string): string {
  let t = text.replace(/�/gu, '');
  const letter = LETTER_LOOP.exec(t);
  if (letter) t = t.slice(0, letter.index + 1);
  const phrase = PHRASE_LOOP.exec(t);
  if (phrase) t = t.slice(0, phrase.index + phrase[1].length);
  return t.trim();
}
