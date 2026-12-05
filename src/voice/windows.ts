/**
 * Cut long audio into pieces for Whisper, so a word is not cut in half.
 *
 * Indian scripts use many tokens per word. Whisper can write at most about 440 tokens
 * for one piece, so Indian-language audio needs shorter pieces than English.
 *
 * Each cut goes in the middle of a real pause: a run of quiet frames at least PAUSE_MS long,
 * found with a simple energy test. When the speech has no such pause near the limit, the cut goes in
 * the quietest 100 ms stretch and the next piece starts OVERLAP_SEC earlier. The words heard twice at that seam
 * are removed again by joinPieces. Pure and deterministic; tested in voice.test.ts.
 */

export interface Piece {
  audio: Float32Array;
  /** This piece starts OVERLAP_SEC before the end of the previous piece (no pause was found). */
  overlap: boolean;
}

const FRAME_SEC = 0.02;
/** A pause must be this long. Shorter silences are often a stop consonant inside a word (the "त्त" in "पत्तियों"). */
export const PAUSE_MS = 150;
/** Without a pause, the cut goes in the quietest stretch of this length, not the quietest single frame. */
const DIP_MS = 100;
export const OVERLAP_SEC = 0.6;

function frameRms(audio: Float32Array, frame: number): Float32Array {
  const n = Math.floor(audio.length / frame);
  const out = new Float32Array(n);
  for (let f = 0; f < n; f++) {
    let e = 0;
    for (let i = f * frame; i < (f + 1) * frame; i++) e += audio[i] * audio[i];
    out[f] = Math.sqrt(e / frame);
  }
  return out;
}

function percentile(values: Float32Array, p: number): number {
  if (!values.length) return 0;
  const s = Float32Array.from(values).sort();
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
}

/**
 * Energy level below which a frame counts as quiet: a little above the room noise
 * (the quietest tenth of the frames), and always well below the speech level.
 */
export function quietLevel(rms: Float32Array): number {
  const floor = percentile(rms, 0.1);
  const loud = percentile(rms, 0.9);
  return Math.min(Math.max(floor * 2.5, 1e-4), loud * 0.15);
}

export function cutPieces(audio: Float32Array, rate: number, maxSec: number, minSec = maxSec * 0.6): Piece[] {
  const max = Math.floor(maxSec * rate);
  const min = Math.floor(minSec * rate);
  const frame = Math.max(1, Math.floor(rate * FRAME_SEC));
  const overlap = Math.floor(OVERLAP_SEC * rate);
  const needRun = Math.ceil(PAUSE_MS / 1000 / FRAME_SEC);
  const dip = Math.round(DIP_MS / 1000 / FRAME_SEC);
  const rms = frameRms(audio, frame);
  const quiet = quietLevel(rms);
  const out: Piece[] = [];
  let start = 0;
  let overlapped = false;
  while (audio.length - start > max) {
    const f0 = Math.ceil((start + min) / frame);
    const f1 = Math.floor((start + max) / frame); // frames f0..f1-1 lie inside [min, max]
    // 1. The longest run of quiet frames. On a tie, the later run (longer pieces, fewer seams).
    let bestLen = 0;
    let bestMid = -1;
    let run = 0;
    for (let f = f0; f <= f1; f++) {
      if (f < f1 && rms[f] <= quiet) {
        run++;
        continue;
      }
      if (run >= needRun && run >= bestLen) {
        bestLen = run;
        bestMid = (f - run) * frame + Math.floor((run * frame) / 2);
      }
      run = 0;
    }
    if (bestMid > start) {
      out.push({ audio: audio.subarray(start, bestMid), overlap: overlapped });
      start = bestMid;
      overlapped = false;
      continue;
    }
    // 2. No pause: cut in the quietest 100 ms stretch, and let the next piece hear the seam again.
    let cut = start + max;
    let lowest = Infinity;
    for (let f = f0; f + dip <= f1; f++) {
      let e = 0;
      for (let g = f; g < f + dip; g++) e += rms[g] * rms[g];
      if (e < lowest) {
        lowest = e;
        cut = f * frame + Math.floor((dip * frame) / 2);
      }
    }
    out.push({ audio: audio.subarray(start, cut), overlap: overlapped });
    start = Math.max(start + 1, cut - overlap);
    overlapped = true;
  }
  if (audio.length > start) out.push({ audio: audio.subarray(start), overlap: overlapped });
  return out;
}

/**
 * Give a piece a soft start and end: a 30 ms fade and 0.3 s of silence on both sides.
 * Tested: a piece that starts in the middle of a word made the Hindi fine-tune write whole invented
 * sentences ("उन्होंने बताया कि प्रदेश में ..."). With the soft edges this mostly stopped.
 */
export function padPiece(audio: Float32Array, rate: number, padSec = 0.3, fadeSec = 0.03): Float32Array {
  const pad = Math.floor(padSec * rate);
  const fade = Math.min(Math.floor(fadeSec * rate), Math.floor(audio.length / 2));
  const out = new Float32Array(audio.length + 2 * pad);
  out.set(audio, pad);
  for (let i = 0; i < fade; i++) {
    const g = i / fade;
    out[pad + i] *= g;
    out[pad + audio.length - 1 - i] *= g;
  }
  return out;
}

/** The audio of each piece (see cutPieces). */
export function splitAtPauses(audio: Float32Array, rate: number, maxSec: number, minSec = maxSec * 0.6): Float32Array[] {
  return cutPieces(audio, rate, maxSec, minSec).map((p) => p.audio);
}

const bare = (w: string) => w.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');

/**
 * Join the text of two pieces whose audio overlaps. Whisper writes the words in the overlap twice:
 * at the end of `prev` and at the start of `next`. Find the longest run of words (up to 6) that ends
 * `prev` and starts `next`, and keep it once. The word at the cut may be half heard on one side
 * ("उत्त" | "उत्तर"); then the longer form is kept. With no match, both texts are kept as they are.
 */
export function mergeSeam(prev: string, next: string, maxWords = 6): string {
  const p = prev.trim().split(/\s+/).filter(Boolean);
  const n = next.trim().split(/\s+/).filter(Boolean);
  if (!p.length) return n.join(' ');
  if (!n.length) return p.join(' ');
  for (let k = Math.min(maxWords, p.length, n.length); k >= 1; k--) {
    const tail = p.slice(p.length - k);
    const head = n.slice(0, k);
    let ok = true;
    for (let i = 0; i < k && ok; i++) {
      const a = bare(tail[i]);
      const b = bare(head[i]);
      if (!a || !b) ok = a === b;
      else if (a === b) continue;
      // The next piece can start inside the first overlap word; the previous piece can end inside the last one.
      else if (i === 0 && b.length >= 2 && a.endsWith(b)) continue;
      else if (i === k - 1 && a.length >= 2 && b.startsWith(a)) continue;
      else ok = false;
    }
    if (!ok) continue;
    // A single half word is too weak a match on its own.
    if (k === 1 && bare(tail[0]) !== bare(head[0])) continue;
    const seam = tail.map((w, i) => (bare(head[i]).length > bare(w).length ? head[i] : w));
    return [...p.slice(0, p.length - k), ...seam, ...n.slice(k)].join(' ');
  }
  return `${p.join(' ')} ${n.join(' ')}`;
}

/** Join piece texts in order. Pieces that overlap the previous one are merged at the seam. */
export function joinPieces(parts: { text: string; overlap: boolean }[]): string {
  let out = '';
  for (const { text, overlap } of parts) {
    const t = text.trim();
    if (!t) continue;
    out = !out ? t : overlap ? mergeSeam(out, t) : `${out} ${t}`;
  }
  return out;
}

/** Seconds of audio per Whisper piece. */
export function windowSeconds(english: boolean): number {
  return english ? 28 : 10;
}
