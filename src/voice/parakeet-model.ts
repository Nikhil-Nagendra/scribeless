// Parakeet TDT 0.6B v2 on ONNX Runtime. The worker (browser) and the check script (Node) both use this file.
// The input and output names match the files in istupakov/parakeet-tdt-0.6b-v2-onnx.
import type * as OrtWeb from 'onnxruntime-web';
import { argmax, blankId, parseVocab, tdtGreedy, tokensToText } from './parakeet-decode.ts';

type Ort = typeof OrtWeb;

/** Where the model files are. Licence: CC-BY-4.0 (NVIDIA). */
export const PARAKEET_REPO = 'https://huggingface.co/istupakov/parakeet-tdt-0.6b-v2-onnx/resolve/main/';
export const PARAKEET_FILES = {
  preprocessor: 'nemo128.onnx',
  encoder: 'encoder-model.int8.onnx',
  decoder: 'decoder_joint-model.int8.onnx',
  vocab: 'vocab.txt',
} as const;
/** Sizes in bytes, for the progress bar when the server gives no size. */
export const PARAKEET_SIZES: Record<keyof typeof PARAKEET_FILES, number> = {
  preprocessor: 139_764,
  encoder: 652_184_014,
  decoder: 8_998_286,
  vocab: 9_384,
};

const ENC_DIM = 1024;
/** Decoder state: [layers, batch, units]. */
const STATE_SHAPE = [2, 1, 640];
const STATE_SIZE = STATE_SHAPE[0] * STATE_SHAPE[2];

export interface ParakeetFiles {
  preprocessor: ArrayBuffer;
  encoder: ArrayBuffer;
  decoder: ArrayBuffer;
  vocab: string;
}

export interface Parakeet {
  /** Audio: 16 kHz mono. Returns the text. */
  transcribe(audio: Float32Array): Promise<string>;
  dispose(): Promise<void>;
}

type State = [OrtWeb.Tensor, OrtWeb.Tensor];

export async function createParakeet(ort: Ort, files: ParakeetFiles, providers: string[] = ['wasm']): Promise<Parakeet> {
  const opts = { executionProviders: providers, graphOptimizationLevel: 'all' as const };
  const pre = await ort.InferenceSession.create(new Uint8Array(files.preprocessor), opts);
  const enc = await ort.InferenceSession.create(new Uint8Array(files.encoder), opts);
  const dec = await ort.InferenceSession.create(new Uint8Array(files.decoder), opts);
  const vocab = parseVocab(files.vocab);
  const blank = blankId(vocab);
  // The joint output is [vocab tokens (blank included) + duration steps].
  const vocabSize = vocab.length;

  const zeroState = (): State => [
    new ort.Tensor('float32', new Float32Array(STATE_SIZE), STATE_SHAPE),
    new ort.Tensor('float32', new Float32Array(STATE_SIZE), STATE_SHAPE),
  ];

  async function transcribe(audio: Float32Array): Promise<string> {
    const n = audio.length;
    if (n < 400) return '';
    const f = await pre.run({
      waveforms: new ort.Tensor('float32', audio, [1, n]),
      waveforms_lens: new ort.Tensor('int64', BigInt64Array.from([BigInt(n)]), [1]),
    });
    const e = await enc.run({ audio_signal: f.features, length: f.features_lens });
    const out = e.outputs;
    const data = out.data as Float32Array; // [1, 1024, T]
    const T = Math.min(Number(out.dims[2]), Number((e.encoded_lengths.data as BigInt64Array)[0]));
    const stride = Number(out.dims[2]);
    const frame = new Float32Array(ENC_DIM);
    const target = new Int32Array(1);
    const targetLen = Int32Array.from([1]);
    const ids = await tdtGreedy<State>(T, blank, zeroState(), async (last, state, t) => {
      for (let c = 0; c < ENC_DIM; c++) frame[c] = data[c * stride + t];
      target[0] = last;
      const r = await dec.run({
        encoder_outputs: new ort.Tensor('float32', frame, [1, ENC_DIM, 1]),
        targets: new ort.Tensor('int32', target, [1, 1]),
        target_length: new ort.Tensor('int32', targetLen, [1]),
        input_states_1: state[0],
        input_states_2: state[1],
      });
      const o = r.outputs.data as Float32Array;
      return {
        token: argmax(o, 0, vocabSize),
        step: argmax(o, vocabSize, o.length),
        state: [r.output_states_1, r.output_states_2],
      };
    });
    return tokensToText(ids, vocab);
  }

  return {
    transcribe,
    async dispose() {
      await Promise.all([pre.release(), enc.release(), dec.release()]);
    },
  };
}

