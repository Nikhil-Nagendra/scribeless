import { describe, expect, it } from 'vitest';
import { splitScripts } from './engine';
import { Vad } from './recorder';
import { cleanTranscript } from './converse';
import { defaultSttModel, modelsFor, STT_MODELS } from './types';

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
    expect(defaultSttModel('te', true)).toContain('large-v3-turbo');
    expect(defaultSttModel('te', false)).toBe('onnx-community/whisper-small');
  });
  it('every language has a model that runs without a GPU', () => {
    for (const l of ['en', 'hi', 'kn', 'ta', 'te'] as const) expect(modelsFor(l).some((m) => !m.gpuOnly)).toBe(true);
    expect(new Set(STT_MODELS.map((m) => m.id)).size).toBe(STT_MODELS.length);
  });
});
