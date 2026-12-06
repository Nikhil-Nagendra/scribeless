// Copy runtime files into public/, so the app needs no CDN.
// public/ort: ONNX Runtime Web. public/piper: the espeak-ng phonemizer for the Piper voice.
import { copyFileSync, mkdirSync } from 'node:fs';
const copy = (src, dst, files) => {
  mkdirSync(dst, { recursive: true });
  for (const f of files) copyFileSync(src + f, dst + f);
};
copy('node_modules/@huggingface/transformers/dist/', 'public/ort/', ['ort-wasm-simd-threaded.jsep.mjs', 'ort-wasm-simd-threaded.jsep.wasm']);
console.log('ONNX Runtime files copied to public/ort');
copy('node_modules/@diffusionstudio/piper-wasm/build/', 'public/piper/', ['piper_phonemize.wasm', 'piper_phonemize.data']);
console.log('Piper phonemizer files copied to public/piper');
