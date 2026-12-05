import { fold } from '../lib/indic';

/**
 * Number rescue for the Hindi Whisper fine-tune. Pure functions; tested in voice.test.ts.
 *
 * The fine-tune was trained to write numbers as words. When a number is said inside a
 * sentence it sometimes writes nothing at all for it ("भारत को 1947 में आज़ादी मिली" came out as
 * "भारत को आजादी मिली"). At that point the model still gives digit tokens (" 1947") a clear share
 * of its probability, while the greedy choice skips ahead to the next word. In speech without
 * numbers the digit share stayed at or below 0.01 in our tests; at skipped numbers it was 0.03 to 0.26.
 *
 * Rescue: decode once as usual and note every word start where the digit share is high but a
 * non-digit token won. Decode again with a digit forced there. Keep the second text only when it is
 * the first text with a number added (with at most two words that were skipped with it, such as
 * "में" in "1947 में") and every other word unchanged. So a number is only added where the model
 * heard one and the plain decode left a gap; a number the plain decode wrote in words is kept as it was.
 */

/**
 * Digit share at or above this marks a word start where a number may have been skipped.
 * Tested on 43 Hindi clips: 0.03 added 6 of 11 skipped numbers, all correct, and nothing to 20 clips
 * without numbers. 0.02 added one more, but a wrong one ("3 दिन" for "365 दिन"), so 0.03 stays.
 */
export const DIGIT_SHARE = 0.03;

/** A token that is only digits (ASCII or Devanagari), with or without the leading space. */
export const isDigitToken = (text: string) => /^ ?[0-9०-९]+$/.test(text);

export interface DigitStep {
  /** Share of probability on digit tokens at this step. */
  share: number;
  /** Most likely token. */
  top: number;
  /** Most likely digit token. */
  topDigit: number;
}

/** Softmax share of the digit tokens, the top token and the top digit token, from raw logits. */
export function digitStep(logits: ArrayLike<number>, digit: Uint8Array): DigitStep {
  let max = -Infinity;
  let top = 0;
  for (let i = 0; i < logits.length; i++) {
    if (logits[i] > max) {
      max = logits[i];
      top = i;
    }
  }
  let z = 0;
  let d = 0;
  let topDigit = -1;
  let best = -Infinity;
  for (let i = 0; i < logits.length; i++) {
    const e = Math.exp(logits[i] - max);
    z += e;
    if (digit[i]) {
      d += e;
      if (logits[i] > best) {
        best = logits[i];
        topDigit = i;
      }
    }
  }
  return { share: z > 0 ? d / z : 0, top, topDigit };
}

/** True when a digit token should be tried here: high digit share, a non-digit (or the end) won, and the last token was not a digit. */
export function skipSuspected(s: DigitStep, digit: Uint8Array, lastToken: number, share = DIGIT_SHARE): boolean {
  return s.topDigit >= 0 && s.share >= share && !digit[s.top] && !digit[lastToken];
}

const bare = (w: string) => fold(w).replace(/[^\p{L}\p{M}\p{N}]/gu, '');
const isNumberWord = (w: string) => /^[0-9][0-9,.]*$/.test(fold(w).replace(/[^\p{L}\p{M}\p{N},.]/gu, ''));

/** Words the model may drop together with a number: a case ending or a unit ("1947 में", "365 दिन"). */
export const MAX_WORDS_WITH_NUMBER = 2;

/**
 * True when `withNumber` is `plainText` with numbers added and nothing else changed:
 * every word of `plainText` is still there, in order, and each added run of words holds a number
 * plus at most MAX_WORDS_WITH_NUMBER other words. Punctuation, case and nukta do not count.
 */
export function numberAdded(plainText: string, withNumber: string): boolean {
  const a = plainText.split(/\s+/).map(bare).filter(Boolean);
  const b = withNumber.split(/\s+/).filter((w) => bare(w));
  let i = 0;
  let added = 0;
  let run = { number: false, other: 0 };
  const close = () => {
    if (!run.number && run.other) return false;
    run = { number: false, other: 0 };
    return true;
  };
  for (const w of b) {
    if (i < a.length && bare(w) === a[i]) {
      i++;
      if (!close()) return false;
      continue;
    }
    added++;
    if (isNumberWord(w)) run.number = true;
    else if (++run.other > MAX_WORDS_WITH_NUMBER) return false;
  }
  return close() && i === a.length && added > 0;
}
