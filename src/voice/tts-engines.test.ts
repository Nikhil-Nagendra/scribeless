import { describe, expect, it } from 'vitest';
import { normalizeEngine, TTS_ENGINES } from './engines';
import { AudioCache, audioLooksValid, PAUSE, phonemesToIds, quickStart, splitText, splitTimed } from './tts-text';
import { migrateSettings } from './instance';

describe('English voice choice', () => {
  it('keeps the four known engines', () => {
    for (const id of ['kokoro', 'kokoro-in', 'piper-in', 'system']) expect(normalizeEngine(id)).toBe(id);
  });
  it('gives Kokoro for a name this version does not know', () => {
    expect(normalizeEngine('bark')).toBe('kokoro');
    expect(normalizeEngine(undefined)).toBe('kokoro');
    expect(normalizeEngine(7)).toBe('kokoro');
  });
  it('has a label and a hint for each engine', () => {
    expect(TTS_ENGINES.map((e) => e.id)).toEqual(['kokoro', 'kokoro-in', 'piper-in', 'system']);
    for (const e of TTS_ENGINES) expect(e.label && e.hint).toBeTruthy();
  });
  it('migrates old and wrong saved settings', () => {
    expect(migrateSettings({ ttsEngine: 'system' }).ttsEngine).toBe('system');
    expect(migrateSettings({ ttsEngine: 'old-engine' as never }).ttsEngine).toBe('kokoro');
    const s = migrateSettings({ rate: 1.2 });
    expect(s.ttsEngine).toBe('kokoro');
    expect(s.voice).toBe('af_heart');
    expect(s.rate).toBe(1.2);
  });
});

describe('Piper phoneme ids', () => {
  // A small part of a real Piper table.
  const map: Record<string, number[]> = { _: [0], '^': [1], $: [2], ' ': [3], '.': [10], h: [20], ə: [59], l: [24], ˈ: [120], o: [27], ʊ: [100] };
  it('puts the start mark and a pad first, and the end mark last', () => {
    const ids = phonemesToIds(['h', 'ə'], map);
    expect(ids).toEqual([1, 0, 20, 0, 59, 0, 2]);
  });
  it('adds a pad after each phoneme and skips unknown ones', () => {
    expect(phonemesToIds(['h', '#', 'l', '.'], map)).toEqual([1, 0, 20, 0, 24, 0, 10, 0, 2]);
  });
  it('gives only the marks for no phonemes', () => {
    expect(phonemesToIds([], map)).toEqual([1, 0, 2]);
  });
  it('writes every id of a phoneme that has more than one', () => {
    expect(phonemesToIds(['ʊ'], { ...map, ʊ: [7, 8] })).toEqual([1, 0, 7, 0, 8, 0, 2]);
  });
});

describe('text splitting for the voice workers', () => {
  it('splits at sentence ends', () => {
    expect(splitText('My name is Sagar. Question one of ten.')).toEqual(['My name is Sagar.', 'Question one of ten.']);
  });
  it('drops empty parts', () => {
    expect(splitText('  \n ')).toEqual([]);
  });
  it('splits a long part at commas and spaces', () => {
    const long = Array.from({ length: 60 }, (_, i) => `word${i}`).join(' ');
    const parts = splitText(long);
    expect(parts.length).toBeGreaterThan(1);
    for (const p of parts) expect(p.length).toBeLessThanOrEqual(215);
    expect(parts.join(' ')).toBe(long);
  });
});

describe('sound check', () => {
  it('accepts a normal buffer', () => expect(audioLooksValid(Float32Array.from([0, 0.3, -0.5]))).toBe(true));
  it('rejects empty, silent and broken buffers', () => {
    expect(audioLooksValid(new Float32Array(0))).toBe(false);
    expect(audioLooksValid(new Float32Array(100))).toBe(false);
    expect(audioLooksValid(Float32Array.from([0.2, NaN]))).toBe(false);
    expect(audioLooksValid(Float32Array.from([Infinity]))).toBe(false);
  });
});

describe('pauses between parts', () => {
  it('pauses after a sentence and longer at a new point', () => {
    expect(splitTimed('Question 1 of 5. 2 marks.\nName the capital of India.\nSpeak your answer.')).toEqual([
      { text: 'Question 1 of 5.', pause: PAUSE.sentence },
      { text: '2 marks.', pause: PAUSE.point },
      { text: 'Name the capital of India.', pause: PAUSE.point },
      { text: 'Speak your answer.', pause: PAUSE.sentence },
    ]);
  });
  it('keeps option letters and colons short', () => {
    expect(splitTimed('The options are: A. Delhi. B. Mumbai.').map((p) => p.pause)).toEqual([
      PAUSE.clause,
      PAUSE.letter,
      PAUSE.sentence,
      PAUSE.letter,
      PAUSE.sentence,
    ]);
  });
  it('pauses after the Hindi full stop', () => {
    expect(splitTimed('मेरा नाम सागर है। आप कैसे हैं।')[0].pause).toBe(PAUSE.sentence);
  });
  it('gives a new point its pause even without a full stop', () => {
    expect(splitTimed('first take\nsecond take')).toEqual([
      { text: 'first take', pause: PAUSE.point },
      { text: 'second take', pause: PAUSE.word },
    ]);
  });
});

describe('fast first sound', () => {
  it('splits a long first part at a comma', () => {
    const long = 'Photosynthesis is the process by which green plants, using sunlight, make their own food from water and air.';
    const parts = quickStart(splitTimed(`${long} Next.`));
    expect(parts[0]).toEqual({ text: 'Photosynthesis is the process by which green plants, using sunlight,', pause: PAUSE.comma });
    expect(parts[1].text).toBe('make their own food from water and air.');
    expect(parts[2].text).toBe('Next.');
  });

  it('keeps short parts and parts with no comma as they are', () => {
    const short = splitTimed('Question 1. Speak your answer.');
    expect(quickStart(short)).toEqual(short);
    const noComma = splitTimed('a '.repeat(60).trim() + '.');
    expect(quickStart(noComma)).toEqual(noComma);
  });
});

describe('audio cache', () => {
  it('returns a copy, so sending the buffer does not empty the cache', () => {
    const c = new AudioCache();
    const pcm = Float32Array.from([0.1, 0.2]);
    c.set('k', pcm, 24000);
    pcm[0] = 9;
    const a = c.get('k')!;
    expect(Array.from(a.pcm)).toEqual([Float32Array.from([0.1])[0], Float32Array.from([0.2])[0]]);
    a.pcm[0] = 5;
    expect(c.get('k')!.pcm[0]).toBeCloseTo(0.1);
    expect(c.get('k')!.rate).toBe(24000);
  });

  it('drops the oldest entries over the size limit', () => {
    const c = new AudioCache(64);
    c.set('a', new Float32Array(4), 1);
    c.set('b', new Float32Array(4), 1);
    c.get('a');
    c.set('c', new Float32Array(4), 1);
    c.set('d', new Float32Array(4), 1);
    expect(c.size).toBe(4);
    c.set('e', new Float32Array(4), 1);
    expect(c.get('b')).toBeUndefined();
    expect(c.get('a')).toBeDefined();
    expect(c.size).toBe(4);
  });
});
