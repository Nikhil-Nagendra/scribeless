/**
 * Cut long audio into pieces for Whisper. Each cut goes at the quietest point
 * near the target length, so a word is not cut in half.
 *
 * Indian scripts use many tokens per word. Whisper can write at most about 440 tokens
 * for one piece, so Indian-language audio needs shorter pieces than English.
 */
export function splitAtPauses(audio: Float32Array, rate: number, maxSec: number, minSec = maxSec * 0.6): Float32Array[] {
  const max = Math.floor(maxSec * rate);
  const min = Math.floor(minSec * rate);
  const frame = Math.floor(rate * 0.05);
  const out: Float32Array[] = [];
  let start = 0;
  while (audio.length - start > max) {
    let best = start + max;
    let bestEnergy = Infinity;
    // Search the 50 ms frame with the least energy between min and max.
    for (let f = start + min; f + frame <= start + max; f += frame) {
      let e = 0;
      for (let i = f; i < f + frame; i++) e += audio[i] * audio[i];
      if (e < bestEnergy) {
        bestEnergy = e;
        best = f + Math.floor(frame / 2);
      }
    }
    out.push(audio.subarray(start, best));
    start = best;
  }
  if (audio.length > start) out.push(audio.subarray(start));
  return out;
}

/** Seconds of audio per Whisper piece. */
export function windowSeconds(english: boolean): number {
  // Whisper often stops early on long windows. Shorter windows lose less.
  return english ? 20 : 10;
}
