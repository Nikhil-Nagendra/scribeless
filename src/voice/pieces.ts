// Pure helpers for the speech-to-text worker. They decide how to cut audio and when text looks wrong.
// They have no browser parts, so tests can run them.
import { splitAtPauses } from './windows';

/** A piece shorter than this joins its neighbour. No audio is skipped. */
export const MIN_PIECE_SEC = 0.3;
/** Do not split a piece into halves shorter than this. */
export const MIN_SPLIT_SEC = 3;
/** Below this much speech, the coverage check is off. A short answer can be one word. */
export const COVERAGE_MIN_SPEECH_SEC = 4;
/** English: fewer words per second of speech than this means Whisper stopped early. Normal speech is about 2.5. */
export const MIN_WORDS_PER_SEC = 0.8;
/** Indian scripts: fewer characters per second of speech than this means Whisper stopped early. Normal speech is about 12. */
export const MIN_CHARS_PER_SEC = 4;
/** Whisper can write at most this many tokens, start tokens included. */
export const MAX_TOKENS = 444;

/** Seconds of speech in the audio. A speech frame is 20 ms with energy above a floor. */
export function speechSeconds(audio: Float32Array, rate: number): number {
  const frame = Math.max(1, Math.round(rate * 0.02));
  const n = Math.floor(audio.length / frame);
  if (n === 0) return 0;
  const rms = new Float32Array(n);
  for (let f = 0; f < n; f++) {
    let s = 0;
    for (let i = f * frame; i < (f + 1) * frame; i++) s += audio[i] * audio[i];
    rms[f] = Math.sqrt(s / frame);
  }
  // The floor is the quietest 10% of frames. Same rule as the recorder.
  const sorted = Array.from(rms).sort((a, b) => a - b);
  const threshold = Math.max(0.006, (sorted[Math.floor(n * 0.1)] ?? 0) * 3);
  let voiced = 0;
  for (let f = 0; f < n; f++) if (rms[f] > threshold) voiced++;
  return (voiced * frame) / rate;
}

/** Join pieces that are shorter than minSec to a neighbour. The samples stay the same, in the same order. */
export function mergeShortPieces(pieces: Float32Array[], rate: number, minSec = MIN_PIECE_SEC): Float32Array[] {
  const min = minSec * rate;
  const cat = (a: Float32Array, b: Float32Array) => {
    const o = new Float32Array(a.length + b.length);
    o.set(a, 0);
    o.set(b, a.length);
    return o;
  };
  const out: Float32Array[] = [];
  let carry: Float32Array | null = null; // a short first piece waits for the next one
  for (const p of pieces) {
    if (carry) {
      out.push(cat(carry, p));
      carry = null;
    } else if (p.length < min) {
      if (out.length) out[out.length - 1] = cat(out[out.length - 1], p);
      else carry = p;
    } else out.push(p);
  }
  if (carry) out.push(carry); // the whole take is short: keep it as one piece
  return out;
}

/** Cut audio in two at the quietest point near the middle. Returns one piece when it is too short. */
export function splitInHalf(audio: Float32Array, rate: number): Float32Array[] {
  const sec = audio.length / rate;
  if (sec < MIN_SPLIT_SEC * 2) return [audio];
  // The cut falls between 33% and 67%. The rest is then never longer than the maximum, so there are two pieces.
  const halves = splitAtPauses(audio, rate, sec * 0.67, sec * 0.33);
  if (halves.length === 2) return halves;
  const mid = Math.floor(audio.length / 2);
  return [audio.subarray(0, mid), audio.subarray(mid)];
}

/** True when the text is long enough for the speech in the piece. False means Whisper probably stopped early. */
export function coverageOk(text: string, speechSec: number, indic: boolean): boolean {
  if (speechSec < COVERAGE_MIN_SPEECH_SEC) return true;
  if (indic) return text.replace(/\s/g, '').length >= speechSec * MIN_CHARS_PER_SEC;
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  return words >= speechSec * MIN_WORDS_PER_SEC;
}

/** Whisper can fall into a loop ("ददददद...") or cut a character in half. Detect that. */
export function degenerate(text: string): boolean {
  return /�/.test(text) || /(.)\1{7,}/u.test(text) || /(\S+(?:\s+\S+){0,3})(?:\s+\1){3,}/u.test(text);
}

/** Remove loops and broken characters. Keep one copy of each repeated part, so the real words stay. */
export function collapseRepeats(text: string): string {
  let t = text.replace(/�+/gu, '');
  for (let i = 0; i < 5; i++) {
    const next = t.replace(/(.)\1{7,}/gu, '$1').replace(/(\S+(?:\s+\S+){0,3})(?:\s+\1){3,}/gu, '$1');
    if (next === t) break;
    t = next;
  }
  return t.trim();
}
