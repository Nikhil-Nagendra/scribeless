import { describe, expect, it } from 'vitest';
import { collapseRepeats, coverageOk, degenerate, joinSentences, mergeShortPieces, speechSeconds, splitInHalf, splitSentences } from './pieces';
import { takeFull, trimSilence } from './recorder';
import { splitAtPauses, windowSeconds } from './windows';

const rate = 16000;
/** Noise-like tone for `sec` seconds with silent gaps. */
function speech(sec: number, gaps: [number, number][] = []): Float32Array {
  const a = new Float32Array(Math.round(sec * rate));
  for (let i = 0; i < a.length; i++) {
    const t = i / rate;
    a[i] = gaps.some(([s, e]) => t >= s && t < e) ? 0 : 0.2 * Math.sin(i * 0.3) * (0.6 + 0.4 * Math.sin(i * 0.001));
  }
  return a;
}
/** Compare big arrays by loop. toEqual is too slow on them. */
const same = (a: Float32Array, b: Float32Array) => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};
const concat = (ps: Float32Array[]) => {
  const o = new Float32Array(ps.reduce((n, p) => n + p.length, 0));
  let k = 0;
  for (const p of ps) {
    o.set(p, k);
    k += p.length;
  }
  return o;
};

describe('mergeShortPieces', () => {
  it('keeps every sample in order', () => {
    const a = speech(40);
    const pieces = [a.subarray(0, 16000 * 10), a.subarray(16000 * 10, 16000 * 10 + 1000), a.subarray(16000 * 10 + 1000, 16000 * 30), a.subarray(16000 * 30, 16000 * 30 + 500)];
    const merged = mergeShortPieces(pieces, rate);
    expect(merged).toHaveLength(2);
    expect(same(concat(merged), concat(pieces))).toBe(true);
  });
  it('joins a short first piece to the next one', () => {
    const merged = mergeShortPieces([new Float32Array(100), new Float32Array(16000)], rate);
    expect(merged).toHaveLength(1);
    expect(merged[0].length).toBe(16100);
  });
  it('keeps a lone short piece', () => {
    expect(mergeShortPieces([new Float32Array(100)], rate)[0].length).toBe(100);
  });
  it('works on real cuts', () => {
    const a = speech(43);
    const merged = mergeShortPieces(splitAtPauses(a, rate, windowSeconds(true)), rate);
    expect(same(concat(merged), a)).toBe(true);
  });
});

describe('splitInHalf', () => {
  it('cuts at the quiet point and loses no sample', () => {
    const a = speech(12, [[5.8, 6.2]]);
    const h = splitInHalf(a, rate);
    expect(h).toHaveLength(2);
    expect(Math.abs(h[0].length / rate - 6)).toBeLessThan(0.3);
    expect(same(concat(h), a)).toBe(true);
  });
  it('does not cut a piece shorter than twice the minimum', () => {
    expect(splitInHalf(speech(5), rate)).toHaveLength(1);
  });
  it('always gives two pieces for a long piece', () => {
    for (const sec of [6, 7.3, 20, 28]) expect(splitInHalf(speech(sec), rate)).toHaveLength(2);
  });
});

describe('speechSeconds', () => {
  it('is zero for silence and counts speech only', () => {
    expect(speechSeconds(new Float32Array(rate * 2), rate)).toBe(0);
    const s = speechSeconds(speech(10, [[0, 4]]), rate);
    expect(s).toBeGreaterThan(5.5);
    expect(s).toBeLessThan(6.5);
  });
});

describe('coverageOk', () => {
  it('passes a short piece with few words', () => {
    expect(coverageOk('yes', 2, false)).toBe(true);
  });
  it('fails English text that is too short for the speech', () => {
    expect(coverageOk('the cell is', 15, false)).toBe(false);
    expect(coverageOk(Array(40).fill('word').join(' '), 15, false)).toBe(true);
  });
  it('uses characters for Indian scripts', () => {
    expect(coverageOk('నమస్కారం', 10, true)).toBe(false);
    expect(coverageOk('నమస్కారం నా పేరు రాము ఇది తెలుగు పరీక్ష నమస్కారం నా పేరు రాము', 10, true)).toBe(true);
  });
});

describe('degenerate and collapseRepeats', () => {
  it('detects loops and broken characters', () => {
    expect(degenerate('ददददददददद')).toBe(true);
    expect(degenerate('so so so so so')).toBe(true);
    expect(degenerate('a � b')).toBe(true);
    expect(degenerate('The cell has a nucleus.')).toBe(false);
  });
  it('keeps the real words and one copy of the loop', () => {
    expect(collapseRepeats('The answer is the same the same the same the same the same')).toBe('The answer is the same');
    expect(collapseRepeats('क ददददददददद ख')).toBe('क द ख');
    expect(collapseRepeats('ab� cd')).toBe('ab cd');
    expect(degenerate(collapseRepeats('go go go go go go end'))).toBe(false);
  });
  it('leaves normal text alone', () => {
    expect(collapseRepeats('Plants make food by photosynthesis.')).toBe('Plants make food by photosynthesis.');
  });
});

describe('recorder limits', () => {
  it('reports a full take at the limit', () => {
    expect(takeFull(299 * 48000, 48000)).toBe(false);
    expect(takeFull(300 * 48000, 48000)).toBe(true);
  });
  it('keeps a margin of 250 ms before and after speech', () => {
    const pcm = new Float32Array(rate * 3);
    pcm.set(speech(1), rate);
    const { trimmed } = trimSilence(pcm, rate);
    expect(trimmed.length / rate).toBeGreaterThanOrEqual(1.5 - 0.02);
  });
});

describe('sentences from long silences', () => {
  const R = 16000;
  /** Speech (a loud tone with a little noise) and silence (faint noise), in seconds. */
  const take = (...spans: [boolean, number][]) => {
    const out: number[] = [];
    let seed = 1;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.002;
    for (const [speech, sec] of spans) for (let i = 0; i < sec * R; i++) out.push((speech ? 0.3 * Math.sin(i * 0.07) : 0) + rnd());
    return new Float32Array(out);
  };
  const lens = (a: Float32Array[]) => a.map((x) => Math.round((x.length / R) * 10) / 10);

  it('cuts in the middle of each long silence', () => {
    const a = take([false, 0.3], [true, 2], [false, 1], [true, 3], [false, 1.2], [true, 1.5], [false, 0.5]);
    const s = splitSentences(a, R);
    expect(s.length).toBe(3);
    expect(lens(s)).toEqual([2.8, 4.1, 2.6]);
    // No sample is lost.
    expect(s.reduce((n, x) => n + x.length, 0)).toBe(a.length);
  });

  it('a short pause is not a sentence end', () => {
    const a = take([true, 2], [false, 0.5], [true, 2], [false, 0.7], [true, 2]);
    expect(splitSentences(a, R).length).toBe(1);
  });

  it('silence at the start and end does not cut', () => {
    expect(splitSentences(take([false, 2], [true, 3], [false, 2]), R).length).toBe(1);
    expect(splitSentences(take([false, 2]), R).length).toBe(1);
  });

  it('a short word between silences joins the next sentence', () => {
    const a = take([true, 2], [false, 1], [true, 0.4], [false, 1], [true, 2]);
    expect(lens(splitSentences(a, R))).toEqual([2.5, 3.9]);
    // A short word at the end joins the sentence before it.
    const b = take([true, 2], [false, 1], [true, 0.4]);
    expect(splitSentences(b, R).length).toBe(1);
  });

  it('adds a full stop where the text has no mark', () => {
    expect(joinSentences(['ಸಸ್ಯಗಳು ಆಹಾರ ತಯಾರಿಸುತ್ತವೆ', 'ಬೆಳಕು ಬೇಕು'], 'kn')).toBe('ಸಸ್ಯಗಳು ಆಹಾರ ತಯಾರಿಸುತ್ತವೆ. ಬೆಳಕು ಬೇಕು');
    expect(joinSentences(['पानी उबलता है', 'भाप बनती है'], 'hi')).toBe('पानी उबलता है। भाप बनती है');
    expect(joinSentences(['done.', 'why?', 'next'], 'ta')).toBe('done. why? next');
    expect(joinSentences(['one', '', ' two '], 'te')).toBe('one. two');
    expect(joinSentences(['only'], 'kn')).toBe('only');
  });
});
