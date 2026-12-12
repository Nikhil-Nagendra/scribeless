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

/** Which 20 ms frames have speech. A speech frame has energy above a floor: the quietest 10% of frames times 3. */
function speechFrames(audio: Float32Array, rate: number): { voiced: boolean[]; frame: number } {
  const frame = Math.max(1, Math.round(rate * 0.02));
  const n = Math.floor(audio.length / frame);
  if (n === 0) return { voiced: [], frame };
  const rms = new Float32Array(n);
  for (let f = 0; f < n; f++) {
    let s = 0;
    for (let i = f * frame; i < (f + 1) * frame; i++) s += audio[i] * audio[i];
    rms[f] = Math.sqrt(s / frame);
  }
  // The floor is the quietest 10% of frames. Same rule as the recorder.
  const sorted = Array.from(rms).sort((a, b) => a - b);
  const threshold = Math.max(0.006, (sorted[Math.floor(n * 0.1)] ?? 0) * 3);
  return { voiced: Array.from(rms, (r) => r > threshold), frame };
}

/** Seconds of speech in the audio. A speech frame is 20 ms with energy above a floor. */
export function speechSeconds(audio: Float32Array, rate: number): number {
  const { voiced, frame } = speechFrames(audio, rate);
  return (voiced.filter(Boolean).length * frame) / rate;
}

/** A silence this long inside a take ends a sentence. The take itself ends at a longer silence. */
export const SENTENCE_GAP_SEC = 0.8;
/** Speech shorter than this between two long silences is not a sentence. It joins the next one. */
export const MIN_SENTENCE_SEC = 1;

/**
 * Cut a take at its long silences: one piece per sentence. The cut goes in the middle of the silence.
 * Silence at the start and the end does not cut. No sample is lost: the pieces join back to the audio.
 */
export function splitSentences(audio: Float32Array, rate: number, gapSec = SENTENCE_GAP_SEC, minSec = MIN_SENTENCE_SEC): Float32Array[] {
  const { voiced, frame } = speechFrames(audio, rate);
  const gap = Math.round((gapSec * rate) / frame);
  // Cut points in frames.
  const cuts: number[] = [];
  const first = voiced.indexOf(true);
  const last = voiced.lastIndexOf(true);
  if (first < 0) return [audio];
  let run = 0;
  for (let f = first; f <= last; f++) {
    if (!voiced[f]) run++;
    else {
      if (run >= gap) cuts.push(f - Math.ceil(run / 2));
      run = 0;
    }
  }
  // Speech in each piece, in frames. A short piece loses a cut: it joins the next piece (the last one joins the one before).
  const minFrames = (minSec * rate) / frame;
  const speechIn = (a: number, b: number) => voiced.slice(a, b).filter(Boolean).length;
  for (let k = 0; k <= cuts.length && cuts.length; ) {
    const a = k === 0 ? 0 : cuts[k - 1];
    const b = k === cuts.length ? voiced.length : cuts[k];
    if (speechIn(a, b) < minFrames) cuts.splice(k === cuts.length ? k - 1 : k, 1);
    else k++;
  }
  const bounds = [0, ...cuts.map((c) => c * frame), audio.length];
  return bounds.slice(1).map((b, i) => audio.subarray(bounds[i], b));
}

/** Marks that end a sentence or a clause. Text that ends with one needs no full stop. */
const ENDS = /[.,;:!?।॥]["')\]]*$/u;

/**
 * Join the text of each sentence. A sentence that ends with no mark gets one: "।" for Hindi, "." for the others.
 * Empty text is skipped.
 */
export function joinSentences(texts: string[], lang: string): string {
  const mark = lang === 'hi' ? '।' : '.';
  const kept = texts.map((t) => t.trim()).filter(Boolean);
  return kept.map((t, i) => (i < kept.length - 1 && !ENDS.test(t) ? t + mark : t)).join(' ');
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
