// Check the Indian English voices and the Piper voices for Hindi, Kannada, Tamil and Telugu in Node.
// Run: node scripts/check-voices.mjs [out-dir] [--indic] [--stt]
// --indic checks only the four Indian-language voices. --stt also lets Whisper listen to each clip and prints the text.
// It downloads the models the first time (Piper 64 to 77 MB each, Kokoro 8-bit about 90 MB).
// Node cannot run the browser worker path (Web Worker, Cache API). This script runs the same models
// with the same phonemizer and the same steps, and checks the sound: not empty, all finite, a sane peak.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const TEXT = 'My name is Sagar. Question one of ten.';
const out = process.argv[2] && !process.argv[2].startsWith('--') ? resolve(process.argv[2]) : null;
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

// One phonemizer for all Piper voices. It opens its data file in the current folder.
let phonemizer = null;
let phonemeLine = null;
async function getPhonemizer() {
  if (phonemizer) return phonemizer;
  const createPhonemizer = require('@diffusionstudio/piper-wasm/build/piper_phonemize.js');
  const base = resolve('node_modules/@diffusionstudio/piper-wasm/build/') + '/';
  process.chdir(base);
  phonemizer = await createPhonemizer({ print: (l) => (phonemeLine = l), printErr: () => {}, noExitRuntime: true, locateFile: (n) => base + n });
  process.chdir(resolve(base, '../../../..'));
  return phonemizer;
}

// Run one Piper voice. "sid" is the speaker number for a model with many speakers; null for one speaker.
async function piperRun(name, url, text, speaker, minSeconds = 1) {
  const ort = require('onnxruntime-node');
  const mod = await getPhonemizer();
  const cfg = JSON.parse((await download(url + '.json', `${name}.json`)).toString());
  const session = await ort.InferenceSession.create(new Uint8Array(await download(url, `${name}.onnx`)));
  const map = cfg.speaker_id_map ?? {};
  const names = Object.keys(map);
  let sid = null;
  if (names.length) sid = speaker && speaker in map ? map[speaker] : map[names.find((n) => /^[a-z]{2,3}f_/.test(n)) ?? names[0]];
  const wantsSid = session.inputNames.includes('sid');
  if (wantsSid !== (names.length > 0)) console.log(`note ${name}: inputs ${session.inputNames.join(',')}, speakers ${names.length}`);
  const parts = text.match(/[^.!?।]+[.!?।]*/g).map((t) => t.trim());
  const chunks = [];
  for (const t of parts) {
    mod.callMain(['-l', cfg.espeak.voice, '--input', JSON.stringify([{ text: t }]), '--espeak_data', '/espeak-ng-data']);
    const ids = phonemesToIds(JSON.parse(phonemeLine).phonemes, cfg.phoneme_id_map);
    const feeds = {
      input: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
      input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
      scales: new ort.Tensor('float32', Float32Array.from([cfg.inference.noise_scale, cfg.inference.length_scale, cfg.inference.noise_w]), [3]),
    };
    if (wantsSid) feeds.sid = new ort.Tensor('int64', BigInt64Array.from([BigInt(sid ?? 0)]), [1]);
    chunks.push(r_(await session.run(feeds)));
  }
  const pcm = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of chunks) { pcm.set(c, at); at += c.length; }
  return { pcm, rate: cfg.audio.sample_rate, sid };
}
const r_ = (r) => r.output.data;

async function piper() {
  const R = 'https://huggingface.co/navgurukul-ai-labs/text-to-speech-en-IN-piper/resolve/main/en_IN-dataset=spicor-english-base=ljspeech-epochs=1089.onnx';
  const { pcm, rate } = await piperRun('piper-en_IN-spicor', R, TEXT, null);
  return report('piper-en_IN-spicor', pcm, rate);
}

// Indian-language Piper voices. Same table as src/voice/piper-voices.ts (repeated here, because that file is TypeScript).
const RH = 'https://huggingface.co/rhasspy/piper-voices/resolve/main/';
const INDIC = [
  { lang: 'hi', url: `${RH}hi/hi_IN/priyamvada/medium/hi_IN-priyamvada-medium.onnx`, text: 'मेरा नाम सागर है।', speaker: null, expect: 'मेरा नाम सागर है' },
  { lang: 'kn', url: `${RH}kn/kn_IN/google/medium/kn_IN-google-medium.onnx`, text: 'ನನ್ನ ಹೆಸರು ಸಾಗರ್.', speaker: 'knf_09696', expect: 'ನನ್ನ ಹೆಸರು ಸಾಗರ್' },
  { lang: 'ta', url: `${RH}ta/ta_IN/google/medium/ta_IN-google-medium.onnx`, text: 'என் பெயர் சாகர்.', speaker: 'taf_04125', expect: 'என் பெயர் சாகர்' },
  { lang: 'te', url: `${RH}te/te_IN/padmavathi/medium/te_IN-padmavathi-medium.onnx`, text: 'నా పేరు సాగర్.', speaker: null, expect: 'నా పేరు సాగర్' },
];

// Optional: node scripts/check-voices.mjs out --stt  writes what Whisper hears in each clip.
async function indic(withStt) {
  const oks = [];
  let asr = null;
  if (withStt) {
    const { pipeline } = await import('@huggingface/transformers');
    asr = await pipeline('automatic-speech-recognition', 'onnx-community/whisper-small', { dtype: 'q8', device: 'cpu' });
  }
  for (const v of INDIC) {
    const name = `piper-${v.lang}`;
    const { pcm, rate, sid } = await piperRun(name, v.url, v.text, v.speaker);
    // A short sentence: 0.8 to 8 seconds.
    const ok = report(name, pcm, rate) && pcm.length / rate < 8;
    console.log(`  speaker id ${sid}, text "${v.text}"`);
    if (asr) {
      // Whisper wants 16 kHz. Resample by linear interpolation.
      const n = Math.round((pcm.length * 16000) / rate);
      const x = new Float32Array(n);
      for (let i = 0; i < n; i++) { const p = (i * rate) / 16000, j = Math.floor(p); x[i] = pcm[j] + ((pcm[j + 1] ?? pcm[j]) - pcm[j]) * (p - j); }
      const r = await asr(x, { language: { hi: 'hindi', kn: 'kannada', ta: 'tamil', te: 'telugu' }[v.lang], task: 'transcribe' });
      console.log(`  whisper heard: "${r.text.trim()}"`);
    }
    oks.push(ok);
  }
  return oks;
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

const only = process.argv.includes('--indic');
const results = only ? await indic(process.argv.includes('--stt')) : [await piper(), await kokoro('hf_alpha'), await kokoro('af_heart'), ...(await indic(process.argv.includes('--stt')))];
console.log(results.every(Boolean) ? 'ALL PASS' : 'SOME FAILED');
process.exit(results.every(Boolean) ? 0 : 1);
