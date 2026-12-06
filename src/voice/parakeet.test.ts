import { describe, expect, it } from 'vitest';
import { argmax, blankId, parseVocab, tdtGreedy, tokensToText, type JointOut } from './parakeet-decode';
import { isParakeet, modelsFor, PARAKEET_MODEL, STT_MODELS, defaultSttModel } from './types';

const VOCAB_TEXT = ['<unk> 0', '▁hello 1', '▁wor 2', 'ld 3', '. 4', '▁, 5', '<blk> 6', ''].join('\n');

describe('parakeet vocab', () => {
  it('reads ids and turns the word mark into a space', () => {
    const v = parseVocab(VOCAB_TEXT);
    expect(v[1]).toBe(' hello');
    expect(v[3]).toBe('ld');
    expect(blankId(v)).toBe(6);
  });
  it('joins tokens: no leading space, no space before punctuation', () => {
    const v = parseVocab(VOCAB_TEXT);
    expect(tokensToText([1, 2, 3, 4], v)).toBe('hello world.');
    expect(tokensToText([1, 5, 2, 3], v)).toBe('hello, world');
    expect(tokensToText([], v)).toBe('');
  });
  it('argmax gives an index inside the range', () => {
    expect(argmax([1, 9, 3, 7, 8], 0, 3)).toBe(1);
    expect(argmax([1, 9, 3, 7, 8], 2, 5)).toBe(2);
  });
});

describe('tdtGreedy', () => {
  const BLANK = 9;
  // The fake joint reads a script: for each frame t, a list of [token, step] answers in order.
  function fake(script: Record<number, [number, number][]>) {
    const seen: Record<number, number> = {};
    const lasts: number[] = [];
    const joint = async (last: number, state: number, t: number): Promise<JointOut<number>> => {
      lasts.push(last);
      const k = (seen[t] = (seen[t] ?? -1) + 1);
      const [token, step] = script[t]?.[k] ?? [BLANK, 1];
      return { token, step, state: state + 1 };
    };
    return { joint, lasts };
  }

  it('keeps tokens, skips blanks, and jumps by the step', async () => {
    const { joint } = fake({ 0: [[1, 2]], 2: [[BLANK, 1]], 3: [[2, 1]] });
    expect(await tdtGreedy(5, BLANK, 0, joint)).toEqual([1, 2]);
  });
  it('stays on the frame when the step is 0 and the token is not blank', async () => {
    const { joint, lasts } = fake({ 0: [[1, 0], [2, 0], [BLANK, 1]] });
    expect(await tdtGreedy(2, BLANK, 0, joint)).toEqual([1, 2]);
    expect(lasts.slice(0, 3)).toEqual([BLANK, 1, 2]); // the last token feeds the next step
  });
  it('moves on after the maximum tokens for one frame', async () => {
    const { joint } = fake({ 0: Array.from({ length: 5 }, () => [1, 0] as [number, number]) });
    expect(await tdtGreedy(1, BLANK, 0, joint, 3)).toEqual([1, 1, 1]);
  });
  it('does not change the decoder state on a blank', async () => {
    const states: number[] = [];
    const joint = async (_l: number, s: number, t: number): Promise<JointOut<number>> => {
      states.push(s);
      return { token: t === 0 ? 1 : BLANK, step: 1, state: s + 1 };
    };
    await tdtGreedy(3, BLANK, 0, joint);
    expect(states).toEqual([0, 1, 1]);
  });
  it('returns nothing for no frames', async () => {
    expect(await tdtGreedy(0, BLANK, 0, fake({}).joint)).toEqual([]);
  });
});

describe('parakeet model entry', () => {
  it('is an English-only choice for the processor', () => {
    const m = STT_MODELS.find((x) => x.id === PARAKEET_MODEL)!;
    expect(m.langs).toEqual(['en']);
    expect(m.gpuOnly).toBe(false);
    expect(m.source).toContain('CC-BY-4.0');
    expect(m.size).toBe('about 670 MB');
    expect(modelsFor('en').some((x) => x.id === PARAKEET_MODEL)).toBe(true);
    expect(modelsFor('hi').some((x) => x.id === PARAKEET_MODEL)).toBe(false);
    expect(isParakeet(PARAKEET_MODEL)).toBe(true);
    expect(isParakeet('onnx-community/whisper-small.en')).toBe(false);
  });
  it('is not the default', () => {
    expect(defaultSttModel('en', true)).toBe('onnx-community/whisper-small.en');
  });
});
