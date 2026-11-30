// Copy ONNX Runtime Web files into public/ort, so the app does not need a CDN.
import { copyFileSync, mkdirSync } from 'node:fs';
const src = 'node_modules/@huggingface/transformers/dist/';
const dst = 'public/ort/';
mkdirSync(dst, { recursive: true });
for (const f of ['ort-wasm-simd-threaded.jsep.mjs', 'ort-wasm-simd-threaded.jsep.wasm']) copyFileSync(src + f, dst + f);
console.log('ONNX Runtime files copied to public/ort');
