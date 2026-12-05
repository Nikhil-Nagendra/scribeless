import { describe, expect, it } from 'vitest';
import { pickVoice, splitScripts } from './engine';
import { Vad } from './recorder';
import { cleanTranscript } from './converse';
import { defaultSttModel, modelsFor, STT_MODELS } from './types';
import { cutPieces, joinPieces, mergeSeam, padPiece, splitAtPauses, windowSeconds } from './windows';
import { DIGIT_SHARE, digitStep, isDigitToken, numberAdded, skipSuspected } from './numbers';

describe('script split for mixed-language speech', () => {
  it('keeps one run for plain Hindi or English', () => {
    expect(splitScripts('नमस्ते, आप कैसे हैं?')).toEqual([{ text: 'नमस्ते, आप कैसे हैं?', indic: true }]);
    expect(splitScripts('Question 3 of 8.')).toEqual([{ text: 'Question 3 of 8.', indic: false }]);
  });
  it('splits English words and digits out of Indian-language text', () => {
    const s = splitScripts('प्रश्न 3 का उत्तर photosynthesis है');
    expect(s.map((x) => x.indic)).toEqual([true, false, true, false, true]);
    expect(s[1].text).toBe('3');
    expect(s[3].text).toBe('photosynthesis');
  });
  it('handles Kannada, Tamil and Telugu', () => {
    expect(splitScripts('ಮುಂದಿನ ಪ್ರಶ್ನೆ')[0].indic).toBe(true);
    expect(splitScripts('அடுத்த கேள்வி')[0].indic).toBe(true);
    expect(splitScripts('తదుపరి ప్రశ్న')[0].indic).toBe(true);
  });
  it('drops punctuation-only runs', () => {
    expect(splitScripts(' . , ')).toEqual([]);
  });
});

describe('voice detector', () => {
  const run = (vad: Vad, rms: number, frames: number) => {
    const ev: string[] = [];
    for (let i = 0; i < frames; i++) {
      const e = vad.push(rms);
      if (e) ev.push(e);
    }
    return ev;
  };
  it('finds speech start and end after the pause', () => {
    const vad = new Vad(20, 1000);
    expect(run(vad, 0.003, 50)).toEqual([]);
    expect(run(vad, 0.1, 20)).toEqual(['start']);
    expect(run(vad, 0.003, 40)).toEqual([]); // 800 ms: still thinking
    expect(run(vad, 0.003, 15)).toEqual(['end']);
  });
  it('a short pause does not end the take', () => {
    const vad = new Vad(20, 1500);
    run(vad, 0.003, 30);
    run(vad, 0.1, 10);
    expect(run(vad, 0.003, 50)).toEqual([]);
    expect(run(vad, 0.1, 10)).toEqual([]);
    expect(vad.speaking).toBe(true);
  });
  it('adapts to a noisy room', () => {
    const vad = new Vad(20, 1000);
    expect(run(vad, 0.02, 300)).toEqual([]); // steady fan noise is not speech
    expect(run(vad, 0.15, 10)).toEqual(['start']);
  });
});

describe('transcript cleaning', () => {
  it('removes non-speech tags', () => {
    expect(cleanTranscript('[BLANK_AUDIO]', 2)).toBeNull();
    expect(cleanTranscript('(music) The answer is 5.', 2)).toBe('The answer is 5.');
  });
  it('drops Whisper hallucinations from short noise', () => {
    expect(cleanTranscript('Thank you.', 0.5)).toBeNull();
    expect(cleanTranscript('you', 0.4)).toBeNull();
    expect(cleanTranscript('Thank you.', 3)).toBe('Thank you.');
  });
  it('keeps Indian-language text', () => {
    expect(cleanTranscript('मेरा नाम सागर है', 1.5)).toBe('मेरा नाम सागर है');
  });
});

describe('speech model choice', () => {
  it('uses Indian-speech fine-tunes for Hindi and Kannada', () => {
    expect(defaultSttModel('hi', true)).toContain('hindi');
    expect(defaultSttModel('kn', false)).toContain('kannada');
  });
  it('picks the models that passed our clip tests', () => {
    expect(defaultSttModel('en', true)).toBe('onnx-community/whisper-small.en');
    expect(defaultSttModel('ta', true)).toBe('onnx-community/whisper-small');
    expect(defaultSttModel('te', true)).toBe('scribeless/whisper-telugu-base');
    expect(defaultSttModel('te', false)).toBe('scribeless/whisper-telugu-base');
  });
  it('every language has a model that runs without a GPU', () => {
    for (const l of ['en', 'hi', 'kn', 'ta', 'te'] as const) expect(modelsFor(l).some((m) => !m.gpuOnly)).toBe(true);
    expect(new Set(STT_MODELS.map((m) => m.id)).size).toBe(STT_MODELS.length);
  });
});

describe('splitAtPauses', () => {
  const rate = 1000;
  // Loud audio with a quiet gap from 8.0 s to 8.3 s.
  function speech(sec: number, gaps: [number, number][]) {
    const a = new Float32Array(sec * rate);
    for (let i = 0; i < a.length; i++) {
      const t = i / rate;
      a[i] = gaps.some(([s, e]) => t >= s && t < e) ? 0 : Math.sin(i) * 0.5;
    }
    return a;
  }

  it('keeps short audio in one piece', () => {
    expect(splitAtPauses(speech(5, []), rate, 12)).toHaveLength(1);
  });

  it('cuts at the pause, not at the limit', () => {
    const pieces = splitAtPauses(speech(20, [[8, 8.3]]), rate, 12);
    expect(pieces).toHaveLength(2);
    expect(pieces[0].length / rate).toBeGreaterThanOrEqual(8);
    expect(pieces[0].length / rate).toBeLessThanOrEqual(8.3);
  });

  it('loses no samples and keeps every piece within the limit', () => {
    const a = speech(61, [[9, 9.2], [30, 30.4], [50, 50.15]]);
    const pieces = cutPieces(a, rate, 12);
    // Pieces that overlap the one before repeat OVERLAP_SEC of audio. Without that, the lengths add up exactly.
    const repeated = pieces.filter((p) => p.overlap).length * 0.6 * rate;
    expect(pieces.reduce((n, p) => n + p.audio.length, 0) - repeated).toBe(a.length);
    for (const p of pieces) expect(p.audio.length).toBeLessThanOrEqual(12 * rate);
  });

  it('cuts only in a real pause, not in a short dip inside a word', () => {
    // A 60 ms dip at 8 s (between syllables) and a 200 ms pause at 9.5 s. The dip is quieter, the pause is longer.
    const a = speech(20, [[8, 8.06], [9.5, 9.7]]);
    for (let i = 9.5 * rate; i < 9.7 * rate; i++) a[i] = 0.004 * Math.sin(i);
    const [first, second] = cutPieces(a, rate, 12);
    expect(first.audio.length / rate).toBeGreaterThanOrEqual(9.5);
    expect(first.audio.length / rate).toBeLessThanOrEqual(9.7);
    expect(second.overlap).toBe(false);
  });

  it('with no pause at all, cuts at the quietest point and overlaps the next piece', () => {
    const a = speech(20, []);
    for (let i = 0; i < a.length; i++) a[i] *= i >= 10 * rate && i < 10.02 * rate ? 0.3 : 1;
    const pieces = cutPieces(a, rate, 12);
    expect(pieces).toHaveLength(2);
    expect(pieces[0].audio.length / rate).toBeCloseTo(10.01, 1);
    expect(pieces[1].overlap).toBe(true);
    expect(pieces[0].audio.length + pieces[1].audio.length - 0.6 * rate).toBe(a.length);
  });

  it('gives a piece soft edges: fade and silence on both sides', () => {
    const p = padPiece(new Float32Array(1000).fill(0.5), rate, 0.3, 0.03);
    expect(p.length).toBe(1000 + 600);
    expect([p[0], p[299], p[300], p[1299], p[1599]]).toEqual([0, 0, 0, 0, 0]);
    expect(p[315]).toBeCloseTo(0.25, 5);
    expect(p[800]).toBe(0.5);
  });

  it('is deterministic', () => {
    const a = speech(45, [[7, 7.05], [20, 20.3]]);
    const len = (x: Float32Array) => cutPieces(x, rate, 10).map((p) => [p.audio.length, p.overlap]);
    expect(len(a)).toEqual(len(a.slice()));
  });

  it('uses short pieces for Indian languages', () => {
    expect(windowSeconds(false)).toBeLessThan(windowSeconds(true));
  });
});

describe('seam merge for overlapping pieces', () => {
  it('keeps the words heard in the overlap once', () => {
    expect(mergeSeam('सवाल तीन का उत्तर', 'का उत्तर पैंतालीस है')).toBe('सवाल तीन का उत्तर पैंतालीस है');
    expect(mergeSeam('The plant makes food', 'makes food from sunlight.')).toBe('The plant makes food from sunlight.');
  });
  it('keeps the full form of a word cut in half at the seam', () => {
    expect(mergeSeam('सवाल तीन का उत्त', 'का उत्तर पैंतालीस है')).toBe('सवाल तीन का उत्तर पैंतालीस है');
    expect(mergeSeam('प्रकाश संश्लेषण में', 'श्लेषण में पौधे')).toBe('प्रकाश संश्लेषण में पौधे');
  });
  it('ignores punctuation and case at the seam', () => {
    expect(mergeSeam('the answer is', 'Is, five.')).toBe('the answer is five.');
  });
  it('keeps both texts when they do not overlap', () => {
    expect(mergeSeam('मेरा उत्तर', 'लोकतंत्र है')).toBe('मेरा उत्तर लोकतंत्र है');
    // A half word alone is not a match.
    expect(mergeSeam('मेरा उत्त', 'उत्तर है')).toBe('मेरा उत्त उत्तर है');
  });
  it('joins pieces: plain join after a pause, merge after an overlap', () => {
    expect(
      joinPieces([
        { text: 'very very', overlap: false },
        { text: 'very good', overlap: false },
        { text: 'good answer', overlap: true },
        { text: '', overlap: false },
      ]),
    ).toBe('very very very good answer');
  });
});

describe('Hindi number rescue', () => {
  // Tiny vocabulary: 0 " है", 1 " 45", 2 "4", 3 " उत्तर", 4 end.
  const digit = Uint8Array.from([0, 1, 1, 0, 0]);
  const logits = (p: number[]) => p.map(Math.log);

  it('finds digit tokens', () => {
    expect([' 45', '1947', ' ४५', ' 4a', ' है', '45 '].map(isDigitToken)).toEqual([true, true, true, false, false, false]);
  });
  it('measures the digit share at a step', () => {
    const s = digitStep(logits([0.8, 0.15, 0.05, 0, 0].map((x) => x || 1e-9)), digit);
    expect(s.share).toBeCloseTo(0.2, 3);
    expect(s.top).toBe(0);
    expect(s.topDigit).toBe(1);
  });
  it('suspects a skipped number only when digits have a real share and lost', () => {
    const at = (p: number[], last = 3) => skipSuspected(digitStep(logits(p), digit), digit, last);
    expect(at([0.8, 0.2, 1e-9, 1e-9, 1e-9])).toBe(true); // " है" won, " 45" had 20 %
    expect(at([0.99, 0.005, 0.005, 1e-9, 1e-9])).toBe(false); // ordinary word: digits near zero
    expect(at([0.3, 0.7, 1e-9, 1e-9, 1e-9])).toBe(false); // a digit already won
    expect(at([0.8, 0.2, 1e-9, 1e-9, 1e-9], 1)).toBe(false); // inside a number already
    expect(at([1e-9, 0.1, 1e-9, 1e-9, 0.9])).toBe(true); // the end won, but a number was heard
    expect(DIGIT_SHARE).toBeGreaterThan(0.01); // above the share seen in speech without numbers
  });
  it('accepts a decode that only adds the skipped number', () => {
    expect(numberAdded('सवाल तीन का उत्तर है', 'सवाल तीन का उत्तर 45 है')).toBe(true);
    // The case ending or unit skipped with it comes back too.
    expect(numberAdded('भारत को आजादी मिली', 'भारत को 1947 में आजादी मिली')).toBe(true);
    expect(numberAdded('एक वर्ष में होते हैं', 'एक वर्ष में 365 दिन होते हैं')).toBe(true);
    // Nukta and punctuation do not count as a change.
    expect(numberAdded('लगभग करोड़ किलोमीटर दूर है।', 'लगभग 15 करोड किलोमीटर दूर है')).toBe(true);
  });
  it('rejects a decode that changes any word', () => {
    // The plain decode wrote the number in words: keep it.
    expect(numberAdded('सवाल तीन का उत्तर पैंतालीस है', 'सवाल 3 का उत्तर 45 है')).toBe(false);
    expect(numberAdded('उत्तर दो सौ पचास रुपए है', 'उत्तर 25 रुपए है')).toBe(false);
    expect(numberAdded('सात में बारह और अठारह का योग', 'सात में 12 और 18 का योग')).toBe(false);
    // Words added without a number, or too many words with it.
    expect(numberAdded('मेरा उत्तर है', 'मेरा उत्तर यह है')).toBe(false);
    expect(numberAdded('भारत को मिली', 'भारत को 1947 में आज़ादी जल्दी मिली')).toBe(false);
    // Nothing added.
    expect(numberAdded('उत्तर 45 है', 'उत्तर 45 है')).toBe(false);
  });
});

describe('pickVoice', () => {
  const mac = [
    { name: 'Rishi', lang: 'en-IN' },
    { name: 'Aman', lang: 'en-IN' },
    { name: 'Tara', lang: 'en-IN' },
    { name: 'Daniel', lang: 'en-GB' },
    { name: 'Samantha', lang: 'en-US' },
    { name: 'Lekha', lang: 'hi-IN' },
    { name: 'Geeta', lang: 'te-IN' },
  ];
  it('picks the female Indian English voice, not the male one', () => {
    expect(pickVoice(mac, 'en')?.name).toBe('Tara');
  });
  it('prefers a female voice in another English accent over a male Indian one', () => {
    expect(pickVoice([{ name: 'Rishi', lang: 'en-IN' }, { name: 'Samantha', lang: 'en-US' }], 'en')?.name).toBe('Samantha');
  });
  it('picks female voices on Windows and Chrome', () => {
    const win = [
      { name: 'Microsoft Ravi - English (India)', lang: 'en-IN' },
      { name: 'Microsoft Heera - English (India)', lang: 'en-IN' },
      { name: 'Microsoft Hemant - Hindi (India)', lang: 'hi-IN' },
      { name: 'Microsoft Kalpana - Hindi (India)', lang: 'hi-IN' },
      { name: 'Google UK English Male', lang: 'en-GB' },
    ];
    expect(pickVoice(win, 'en')?.name).toContain('Heera');
    expect(pickVoice(win, 'hi')?.name).toContain('Kalpana');
  });
  it('uses a male voice only when no other voice exists for the language', () => {
    expect(pickVoice([{ name: 'Rishi', lang: 'en-IN' }], 'en')?.name).toBe('Rishi');
    expect(pickVoice([{ name: 'Rishi', lang: 'en-IN' }], 'ta')).toBeUndefined();
  });
});
