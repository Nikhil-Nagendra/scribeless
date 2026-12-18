import { describe, expect, it } from 'vitest';
import { pickVoice, splitScripts } from './engine';
import { PauseWatch, Vad } from './recorder';
import { cleanTranscript, earlyPauseMs, promptEcho } from './converse';
import { defaultSttModel, modelsFor, STT_MODELS } from './types';
import { splitAtPauses, windowSeconds } from './windows';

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

// From a real maths run (18 Dec 2026): "remove that" was written as "x", "1" and "1 x".
describe('text copied from the speech-to-text prompt', () => {
  it('flags a tiny text when the decode with no prompt heard something else', () => {
    expect(promptEcho('x', 'Remove that.')).toBe(true);
    expect(promptEcho('1 x', 'Undo my answer.')).toBe(true);
    expect(promptEcho('1', '')).toBe(true); // near-silence: the decode with no prompt heard nothing
  });
  // Real whisper-small decodes (18 Dec 2026) with the run's prompt: the question and the last part.
  it('flags what Whisper wrote from noise or a quiet command with that prompt', () => {
    expect(promptEcho('x equals 4.', '')).toBe(true); // 2.8 s of room noise; no prompt: [BLANK_AUDIO]
    expect(promptEcho('2 x', '')).toBe(true);
    expect(promptEcho('x = 2x = 7.', '')).toBe(true);
    expect(promptEcho('1 x', 'onto my hands.')).toBe(true); // a quiet "Undo my answer." after the part "1 x"
  });
  it('keeps a real short answer that both decodes heard', () => {
    expect(promptEcho('x', 'X.')).toBe(false);
    expect(promptEcho('1 x', '1x')).toBe(false);
    expect(promptEcho('x', undefined)).toBe(false); // no second decode (other engines, longer takes)
  });
  it('never flags words or longer texts', () => {
    expect(promptEcho('Mars', 'Mars.')).toBe(false);
    expect(promptEcho('Janmashtami', 'Janmash Dhami')).toBe(false);
    expect(promptEcho('x equals 4', 'Remove that.')).toBe(false);
    expect(promptEcho('x equals 4', 'X is equal to 4')).toBe(false);
    expect(promptEcho('a b c d', 'Next question')).toBe(false);
  });
});

describe('speech model choice', () => {
  it('uses Indian-speech fine-tunes for Hindi and Kannada', () => {
    expect(defaultSttModel('hi', true)).toContain('hindi');
    expect(defaultSttModel('kn', false)).toContain('kannada');
  });
  it('picks the models that passed our clip tests', () => {
    expect(defaultSttModel('en', true)).toBe('onnx-community/whisper-small.en');
    expect(defaultSttModel('ta', true)).toBe('ai4bharat/indicconformer-ta');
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
    const a = speech(61, [[9, 9.2], [30, 30.4], [50, 50.1]]);
    const pieces = splitAtPauses(a, rate, 12);
    expect(pieces.reduce((n, p) => n + p.length, 0)).toBe(a.length);
    for (const p of pieces) expect(p.length).toBeLessThanOrEqual(12 * rate);
  });

  it('uses short pieces for Indian languages', () => {
    expect(windowSeconds(false)).toBeLessThan(windowSeconds(true));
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

describe('early speech-to-text in a pause', () => {
  const feed = (w: PauseWatch, loud: boolean, frames: number) => {
    const out: string[] = [];
    for (let i = 0; i < frames; i++) {
      const e = w.push(loud);
      if (e) out.push(e);
    }
    return out;
  };

  it('snaps once after the quiet time', () => {
    const w = new PauseWatch(20, 700);
    expect(feed(w, true, 10)).toEqual([]);
    expect(feed(w, false, 34)).toEqual([]);
    expect(feed(w, false, 1)).toEqual(['snap']);
    expect(feed(w, false, 100)).toEqual([]);
  });

  it('marks the snap out of date when sound comes after it, then snaps again', () => {
    const w = new PauseWatch(20, 700);
    feed(w, true, 5);
    expect(feed(w, false, 35)).toEqual(['snap']);
    expect(feed(w, true, 3)).toEqual(['resume']);
    expect(feed(w, false, 35)).toEqual(['snap']);
  });

  it('a short sound before the quiet time resets the count', () => {
    const w = new PauseWatch(20, 700);
    feed(w, false, 30);
    feed(w, true, 1);
    expect(feed(w, false, 30)).toEqual([]);
  });

  it('starts at about a third of the pause, never under 400 ms', () => {
    expect(earlyPauseMs(2000)).toBe(700);
    expect(earlyPauseMs(1200)).toBe(420);
    expect(earlyPauseMs(800)).toBe(400);
  });
});
