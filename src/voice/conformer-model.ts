// AI4Bharat IndicConformer (CTC, int8) on ONNX Runtime. The worker (browser) and the check script (Node) both use this file.
// The model files are the sherpa-onnx export by parismitaglobalsolutions. The input and output names match those files.
// The audio features come from the nemo80 preprocessor of the Python package onnx-asr (MIT).
import type * as OrtWeb from 'onnxruntime-web';

type Ort = typeof OrtWeb;

/** Where the model files are. The revision is pinned, so the files cannot change under us. Licence: Apache-2.0 (repo), MIT (AI4Bharat). */
export const CONFORMER_REPO = 'https://huggingface.co/parismitaglobalsolutions/indicconformer-sherpa-onnx/resolve/9721eb71eea141fae0982cfcdb9dd2e3d4953c4a/';
export const CONFORMER_LANGS = ['hi', 'kn', 'ta', 'te'] as const;
export type ConformerLang = (typeof CONFORMER_LANGS)[number];
/** One model file per language. All languages share one vocabulary file. */
export const conformerModelFile = (lang: ConformerLang) => `${lang}/model.int8.onnx`;
export const CONFORMER_VOCAB = 'tokens.txt';
/** The preprocessor is served by this site, under the base path (public/models/scribeless/nemo80). */
export const CONFORMER_PREPROCESSOR = 'models/scribeless/nemo80/nemo80.onnx';
/** Sizes in bytes, for the progress bar when the server gives no size. */
export const CONFORMER_SIZES = {
  preprocessor: 89_498,
  vocab: 67_605,
  model: { hi: 197_595_593, kn: 197_595_728, ta: 197_595_513, te: 197_595_693 } satisfies Record<ConformerLang, number>,
};

export interface ConformerFiles {
  preprocessor: ArrayBuffer;
  model: ArrayBuffer;
  vocab: string;
}

export interface Conformer {
  /** Audio: 16 kHz mono. Returns the text. */
  transcribe(audio: Float32Array): Promise<string>;
  dispose(): Promise<void>;
}

/** Read tokens.txt: one "token id" per line. The blank line at the end is dropped. The word mark becomes a space later. */
export function parseTokens(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split('\n')) {
    const l = line.replace(/\r$/, '');
    if (!l.trim()) continue;
    const cut = l.lastIndexOf(' ');
    const id = Number(l.slice(cut + 1));
    if (cut < 0 || !Number.isInteger(id)) throw new Error('Bad vocabulary line: ' + l);
    out[id] = l.slice(0, cut);
  }
  return out;
}

/** Greedy CTC. logprobs is [T, V] in one array. Takes the best token per frame, merges repeats, drops blanks. */
export function ctcGreedy(logprobs: ArrayLike<number>, T: number, V: number, blank: number): number[] {
  const ids: number[] = [];
  let prev = -1;
  for (let t = 0; t < T; t++) {
    let best = 0;
    let bv = -Infinity;
    const at = t * V;
    for (let j = 0; j < V; j++) {
      if (logprobs[at + j] > bv) {
        bv = logprobs[at + j];
        best = j;
      }
    }
    if (best !== prev && best !== blank) ids.push(best);
    prev = best;
  }
  return ids;
}

/** Join the tokens. The word mark becomes a space. */
export function idsToText(ids: number[], tokens: string[]): string {
  return ids.map((i) => tokens[i] ?? '').join('').replace(/▁/g, ' ').trim();
}

export async function createConformer(ort: Ort, files: ConformerFiles, providers: string[] = ['wasm']): Promise<Conformer> {
  const opts = { executionProviders: providers, graphOptimizationLevel: 'all' as const };
  const pre = await ort.InferenceSession.create(new Uint8Array(files.preprocessor), opts);
  const model = await ort.InferenceSession.create(new Uint8Array(files.model), opts);
  const tokens = parseTokens(files.vocab);
  // The blank is the last token (<blk>).
  const blank = tokens.length - 1;

  async function transcribe(audio: Float32Array): Promise<string> {
    const n = audio.length;
    if (n < 400) return '';
    const f = await pre.run({
      waveforms: new ort.Tensor('float32', audio, [1, n]),
      waveforms_lens: new ort.Tensor('int64', BigInt64Array.from([BigInt(n)]), [1]),
    });
    const out = await model.run({ audio_signal: f.features, length: f.features_lens });
    const lp = out.logprobs; // [1, T, V]
    const ids = ctcGreedy(lp.data as Float32Array, Number(lp.dims[1]), Number(lp.dims[2]), blank);
    return idsToText(ids, tokens);
  }

  return {
    transcribe,
    async dispose() {
      await Promise.all([pre.release(), model.release()]);
    },
  };
}
