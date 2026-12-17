// Check IndicConformer in Node. It transcribes WAV files and prints the text and the time.
// Usage: node scripts/check-conformer.mjs <model-folder> <hi|kn|ta|te> clip1.wav [clip2.wav ...]
// The model folder holds nemo80.onnx, tokens.txt and <lang>.int8.onnx (or <lang>/model.int8.onnx).
// A missing model file or tokens.txt is downloaded there from Hugging Face. nemo80.onnx comes from public/models/scribeless/nemo80.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import * as ort from 'onnxruntime-node';
import { CONFORMER_LANGS, CONFORMER_REPO, CONFORMER_VOCAB, conformerModelFile, createConformer } from '../src/voice/conformer-model.ts';

const [dir, lang, ...clips] = process.argv.slice(2);
if (!dir || !CONFORMER_LANGS.includes(lang) || clips.length === 0) {
  console.error('Usage: node scripts/check-conformer.mjs <model-folder> <hi|kn|ta|te> clip1.wav [clip2.wav ...]');
  process.exit(1);
}
mkdirSync(dir, { recursive: true });
const download = async (rel, path) => {
  console.log('Download', rel);
  const res = await fetch(CONFORMER_REPO + rel);
  if (!res.ok) throw new Error(`Download failed (${res.status}): ${rel}`);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, Buffer.from(await res.arrayBuffer()));
};
const prePath = join(dir, 'nemo80.onnx');
if (!existsSync(prePath)) copyFileSync(new URL('../public/models/scribeless/nemo80/nemo80.onnx', import.meta.url), prePath);
const flat = join(dir, `${lang}.int8.onnx`);
const modelPath = existsSync(flat) ? flat : join(dir, conformerModelFile(lang));
if (!existsSync(modelPath)) await download(conformerModelFile(lang), modelPath);
if (!existsSync(join(dir, CONFORMER_VOCAB))) await download(CONFORMER_VOCAB, join(dir, CONFORMER_VOCAB));
const buf = (path) => {
  const b = readFileSync(path);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};

/** Read a mono 16 kHz WAV file (16-bit or 32-bit float). */
function readWav(path) {
  const b = readFileSync(path);
  let at = 12;
  let rate = 0;
  let float = false;
  while (at + 8 <= b.length) {
    const id = b.toString('ascii', at, at + 4);
    const size = b.readUInt32LE(at + 4);
    if (id === 'fmt ') {
      const format = b.readUInt16LE(at + 8);
      const bits = b.readUInt16LE(at + 22);
      float = format === 3 && bits === 32;
      if (b.readUInt16LE(at + 10) !== 1 || (!float && !(format === 1 && bits === 16))) throw new Error('Only mono WAV, 16-bit or 32-bit float');
      rate = b.readUInt32LE(at + 12);
    } else if (id === 'data') {
      if (rate !== 16000) throw new Error(`Need 16 kHz, got ${rate}`);
      const step = float ? 4 : 2;
      const n = Math.floor(Math.min(size, b.length - at - 8) / step);
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) out[i] = float ? b.readFloatLE(at + 8 + i * 4) : b.readInt16LE(at + 8 + i * 2) / 32768;
      return out;
    }
    at += 8 + size + (size % 2);
  }
  throw new Error('No audio data in ' + path);
}

const t0 = performance.now();
const model = await createConformer(
  ort,
  { preprocessor: buf(prePath), model: buf(modelPath), vocab: readFileSync(join(dir, CONFORMER_VOCAB), 'utf8') },
  ['cpu'],
);
console.log(`Loaded in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
for (const clip of clips) {
  const audio = readWav(clip);
  const t = performance.now();
  const text = await model.transcribe(audio);
  console.log(`${clip} (${(audio.length / 16000).toFixed(1)} s audio, ${((performance.now() - t) / 1000).toFixed(2)} s)\n  ${text}`);
}
