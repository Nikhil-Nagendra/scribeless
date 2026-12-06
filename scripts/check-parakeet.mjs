// Check Parakeet in Node. It transcribes WAV files and prints the text and the time.
// Usage: node scripts/check-parakeet.mjs <model-folder> clip1.wav [clip2.wav ...]
// The model folder holds nemo128.onnx, encoder-model.int8.onnx, decoder_joint-model.int8.onnx and vocab.txt.
// When the folder has no files yet, they are downloaded there from Hugging Face.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as ort from 'onnxruntime-node';
import { createParakeet, PARAKEET_FILES, PARAKEET_REPO } from '../src/voice/parakeet-model.ts';

const [dir, ...clips] = process.argv.slice(2);
if (!dir || clips.length === 0) {
  console.error('Usage: node scripts/check-parakeet.mjs <model-folder> clip1.wav [clip2.wav ...]');
  process.exit(1);
}
mkdirSync(dir, { recursive: true });
for (const name of Object.values(PARAKEET_FILES)) {
  const path = join(dir, name);
  if (existsSync(path)) continue;
  console.log('Download', name);
  const res = await fetch(PARAKEET_REPO + name);
  if (!res.ok) throw new Error(`Download failed (${res.status}): ${name}`);
  writeFileSync(path, Buffer.from(await res.arrayBuffer()));
}
const buf = (name) => {
  const b = readFileSync(join(dir, name));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};

/** Read a 16-bit mono 16 kHz WAV file. */
function readWav(path) {
  const b = readFileSync(path);
  let at = 12;
  let rate = 0;
  while (at + 8 <= b.length) {
    const id = b.toString('ascii', at, at + 4);
    const size = b.readUInt32LE(at + 4);
    if (id === 'fmt ') {
      if (b.readUInt16LE(at + 10) !== 1 || b.readUInt16LE(at + 22) !== 16) throw new Error('Only 16-bit mono WAV');
      rate = b.readUInt32LE(at + 12);
    } else if (id === 'data') {
      if (rate !== 16000) throw new Error(`Need 16 kHz, got ${rate}`);
      const n = Math.floor(Math.min(size, b.length - at - 8) / 2);
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) out[i] = b.readInt16LE(at + 8 + i * 2) / 32768;
      return out;
    }
    at += 8 + size + (size % 2);
  }
  throw new Error('No audio data in ' + path);
}

const t0 = performance.now();
const model = await createParakeet(
  ort,
  { preprocessor: buf(PARAKEET_FILES.preprocessor), encoder: buf(PARAKEET_FILES.encoder), decoder: buf(PARAKEET_FILES.decoder), vocab: Buffer.from(buf(PARAKEET_FILES.vocab)).toString('utf8') },
  ['cpu'],
);
console.log(`Loaded in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
for (const clip of clips) {
  const audio = readWav(clip);
  const t = performance.now();
  const text = await model.transcribe(audio);
  console.log(`${clip} (${(audio.length / 16000).toFixed(1)} s audio, ${((performance.now() - t) / 1000).toFixed(2)} s)\n  ${text}`);
}
