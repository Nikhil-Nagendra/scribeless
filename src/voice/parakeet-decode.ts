// Pure parts of the Parakeet speech-to-text worker: vocabulary, text joining, and the TDT greedy loop.
// They have no browser parts, so tests can run them. Ported from the Python package onnx-asr.

/** Parse vocab.txt. Each line is "token id". Returns tokens by id. The word-start mark "▁" becomes a space. */
export function parseVocab(text: string): string[] {
  const tokens: string[] = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    const at = line.lastIndexOf(' ');
    if (at < 0) continue;
    tokens[Number(line.slice(at + 1))] = line.slice(0, at).replace(/▁/g, ' ');
  }
  return tokens;
}

/** Id of the blank token "<blk>". It is the last id. */
export function blankId(vocab: string[]): number {
  const id = vocab.indexOf('<blk>');
  return id >= 0 ? id : vocab.length - 1;
}

/** Join token ids to text. A leading space goes away. A space before punctuation goes away. */
export function tokensToText(ids: number[], vocab: string[]): string {
  return ids
    .map((i) => vocab[i] ?? '')
    .join('')
    .replace(/^\s|\s\B|(\s)\b/g, (_m, keep) => (keep ? ' ' : ''));
}

/** Largest value in a range. Returns its index. */
export function argmax(a: ArrayLike<number>, from = 0, to = a.length): number {
  let best = from;
  for (let i = from + 1; i < to; i++) if (a[i] > a[best]) best = i;
  return best - from;
}

/** One step of the decoder and joint network: the best token and the step (in frames) to move on. */
export interface JointOut<S> {
  token: number;
  step: number;
  state: S;
}

/** Same as onnx-asr: at most this many tokens for one frame when the model gives no step. */
export const MAX_TOKENS_PER_STEP = 10;

/**
 * TDT greedy decoding. At frame t the joint gives a token and a step.
 * A token that is not blank is kept, and it changes the decoder state.
 * A positive step moves t by that step. With step 0, t moves only after a blank or after
 * MAX_TOKENS_PER_STEP tokens.
 */
export async function tdtGreedy<S>(
  frames: number,
  blank: number,
  initial: S,
  joint: (lastToken: number, state: S, t: number) => Promise<JointOut<S>>,
  maxPerStep = MAX_TOKENS_PER_STEP,
): Promise<number[]> {
  const tokens: number[] = [];
  let state = initial;
  let t = 0;
  let emitted = 0;
  while (t < frames) {
    const out = await joint(tokens.length ? tokens[tokens.length - 1] : blank, state, t);
    if (out.token !== blank) {
      state = out.state;
      tokens.push(out.token);
      emitted++;
    }
    if (out.step > 0) {
      t += out.step;
      emitted = 0;
    } else if (out.token === blank || emitted === maxPerStep) {
      t++;
      emitted = 0;
    }
  }
  return tokens;
}
