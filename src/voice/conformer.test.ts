import { describe, expect, it } from 'vitest';
import { ctcGreedy, idsToText, parseTokens } from './conformer-model';
import { conformerId, conformerLang, defaultSttModel, isConformer, isParakeet, modelsFor, STT_MODELS } from './types';

const TOKENS_TEXT = ['<unk> 0', '▁வணக்கம் 1', '▁உலகம் 2', 'ம் 3', '▁ 4', '<blk> 5', ''].join('\n');

describe('conformer tokens', () => {
  it('reads ids and keeps the word mark until the text is joined', () => {
    const t = parseTokens(TOKENS_TEXT);
    expect(t).toHaveLength(6);
    expect(t[1]).toBe('▁வணக்கம்');
    expect(t[5]).toBe('<blk>');
  });
  it('rejects a line without an id', () => {
    expect(() => parseTokens('abc\n')).toThrow();
  });
  it('turns the word mark into a space and trims', () => {
    const t = parseTokens(TOKENS_TEXT);
    expect(idsToText([1, 2], t)).toBe('வணக்கம் உலகம்');
    expect(idsToText([], t)).toBe('');
  });
});

describe('ctcGreedy', () => {
  // Frames of 4 tokens; the blank is 3. Each row gives the best token of one frame.
  const frames = (best: number[], V = 4) => {
    const a = new Float32Array(best.length * V).fill(-10);
    best.forEach((b, t) => (a[t * V + b] = -0.1));
    return a;
  };
  it('merges repeats and drops blanks', () => {
    expect(ctcGreedy(frames([0, 0, 3, 1, 1, 3, 1]), 7, 4, 3)).toEqual([0, 1, 1]);
  });
  it('a blank between two equal tokens keeps both', () => {
    expect(ctcGreedy(frames([2, 3, 2]), 3, 4, 3)).toEqual([2, 2]);
  });
  it('all blanks give nothing, and zero frames give nothing', () => {
    expect(ctcGreedy(frames([3, 3, 3]), 3, 4, 3)).toEqual([]);
    expect(ctcGreedy(new Float32Array(0), 0, 4, 3)).toEqual([]);
  });
});

describe('IndicConformer models', () => {
  it('has one model per language and knows its ids', () => {
    for (const l of ['hi', 'kn', 'ta', 'te'] as const) {
      const id = conformerId(l);
      expect(STT_MODELS.some((m) => m.id === id && m.langs.length === 1 && m.langs[0] === l && !m.gpuOnly)).toBe(true);
      expect(isConformer(id)).toBe(true);
      expect(conformerLang(id)).toBe(l);
    }
    expect(modelsFor('en').some((m) => isConformer(m.id))).toBe(false);
  });
  it('does not mix up other models', () => {
    expect(isConformer('onnx-community/whisper-small')).toBe(false);
    expect(isConformer('ai4bharat/indicconformer-en')).toBe(false);
    expect(conformerLang('scribeless/whisper-telugu-base')).toBeNull();
    expect(isParakeet(conformerId('ta'))).toBe(false);
  });
  it('Tamil defaults to the conformer; the other languages keep their models', () => {
    expect(defaultSttModel('ta', false)).toBe('ai4bharat/indicconformer-ta');
    expect(defaultSttModel('ta', true)).toBe('ai4bharat/indicconformer-ta');
    expect(defaultSttModel('hi', true)).toBe('onnx-community/whisper-hindi-small-ONNX');
    expect(defaultSttModel('kn', true)).toBe('onnx-community/whisper-kannada-base-ONNX');
    expect(defaultSttModel('te', true)).toBe('scribeless/whisper-telugu-base');
    expect(defaultSttModel('en', true)).toBe('onnx-community/whisper-small.en');
  });
});
