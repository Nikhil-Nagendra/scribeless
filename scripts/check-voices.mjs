// Check both Indian English voices in Node. Run: node scripts/check-voices.mjs [out-dir]
// It downloads the models the first time (Piper about 64 MB, Kokoro 8-bit about 90 MB).
// Node cannot run the browser worker path (Web Worker, Cache API). This script runs the same models
// with the same phonemizer and the same steps, and checks the sound: not empty, all finite, a sane peak.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const TEXT = 'My name is Sagar. Question one of ten.';
const out = process.argv[2] ? resolve(process.argv[2]) : null;
if (out) mkdirSync(out, { recursive: true });
const cacheDir = resolve('.tmp/voice-check');
mkdirSync(cacheDir, { recursive: true });

function wav(pcm, rate) {
  const b = Buffer.alloc(44 + pcm.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + pcm.length * 2, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(pcm.length * 2, 40);
  pcm.forEach((s, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, s)) * 32767), 44 + i * 2));
  return b;
}

function report(name, pcm, rate) {
  let peak = 0, finite = true, sum = 0;
  for (const s of pcm) { if (!Number.isFinite(s)) finite = false; peak = Math.max(peak, Math.abs(s)); sum += s * s; }
  const rms = Math.sqrt(sum / pcm.length);
  const seconds = pcm.length / rate;
  const ok = pcm.length > 0 && finite && peak > 0.05 && peak <= 1.5 && seconds > 1 && seconds < 20;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: ${pcm.length} samples, ${seconds.toFixed(2)} s, rate ${rate}, peak ${peak.toFixed(3)}, rms ${rms.toFixed(3)}, finite ${finite}`);
  if (out) writeFileSync(join(out, `${name}.wav`), wav(pcm, rate));
  return ok;
}

async function download(url, name) {
  const f = join(cacheDir, name);
  if (!existsSync(f)) {
    console.log('downloading', url);
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${r.status} ${url}`);
    writeFileSync(f, Buffer.from(await r.arrayBuffer()));
  }
  return readFileSync(f);
}

// Same sentence splitting and id mapping as the browser worker. The source is TypeScript, so repeat the maths here.
function phonemesToIds(phonemes, map) {
  const pad = map['_'][0];
  const ids = [map['^'][0], pad];
  for (const p of phonemes) for (const id of map[p] ?? []) ids.push(id, pad);
  ids.push(map['$'][0]);
  return ids;
}

async function piper() {
  const ort = require('onnxruntime-node');
  const createPhonemizer = require('@diffusionstudio/piper-wasm/build/piper_phonemize.js');
  const base = resolve('node_modules/@diffusionstudio/piper-wasm/build/') + '/';
  let line = null;
  // The phonemizer opens its data file in the current folder.
  process.chdir(base);
  const mod = await createPhonemizer({ print: (l) => (line = l), printErr: () => {}, noExitRuntime: true, locateFile: (n) => base + n });
  process.chdir(resolve(base, '../../../..'));
  const R = 'https://huggingface.co/navgurukul-ai-labs/text-to-speech-en-IN-piper/resolve/main/en_IN-dataset=spicor-english-base=ljspeech-epochs=1089.onnx';
  const cfg = JSON.parse((await download(R + '.json', 'piper.json')).toString());
  const session = await ort.InferenceSession.create(new Uint8Array(await download(R, 'piper.onnx')));
  const parts = TEXT.match(/[^.!?]+[.!?]*/g).map((t) => t.trim());
  const chunks = [];
  for (const t of parts) {
    mod.callMain(['-l', cfg.espeak.voice, '--input', JSON.stringify([{ text: t }]), '--espeak_data', '/espeak-ng-data']);
    const ids = phonemesToIds(JSON.parse(line).phonemes, cfg.phoneme_id_map);
    const r = await session.run({
      input: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
      input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
      scales: new ort.Tensor('float32', Float32Array.from([cfg.inference.noise_scale, cfg.inference.length_scale, cfg.inference.noise_w]), [3]),
    });
    chunks.push(r.output.data);
  }
  const pcm = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of chunks) { pcm.set(c, at); at += c.length; }
  return report('piper-en_IN-spicor', pcm, cfg.audio.sample_rate);
}

async function kokoro(voice) {
  const { KokoroTTS, TextSplitterStream } = await import('kokoro-js');
  const { Tensor } = await import('@huggingface/transformers');
  const tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'q8', device: 'cpu' });
  // Same as the browser worker: phonemize with British English (voice letter "b"), then use the Hindi style vector.
  const style = new Float32Array((await download(`https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/voices/${voice}.bin`, `${voice}.bin`)).buffer.slice(0));
  const chunks = [];
  // Close the stream, or it waits for more text.
  const split = new TextSplitterStream();
  split.push(TEXT);
  split.close();
  for await (const { phonemes } of tts.stream(split, { voice: 'bf_emma' })) {
    const { input_ids } = tts.tokenizer(phonemes, { truncation: true });
    const n = Math.min(Math.max(input_ids.dims.at(-1) - 2, 0), 509);
    const { waveform } = await tts.model({
      input_ids,
      style: new Tensor('float32', style.slice(n * 256, n * 256 + 256), [1, 256]),
      speed: new Tensor('float32', [1], [1]),
    });
    chunks.push(waveform.data);
  }
  const pcm = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of chunks) { pcm.set(c, at); at += c.length; }
  return report(`kokoro-${voice}`, pcm, 24000);
}

const results = [await piper(), await kokoro('hf_alpha'), await kokoro('af_heart')];
console.log(results.every(Boolean) ? 'ALL PASS' : 'SOME FAILED');
process.exit(results.every(Boolean) ? 0 : 1);
