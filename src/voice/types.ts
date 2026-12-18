import type { Lang } from '../lib/i18n';
import { CONFORMER_LANGS, type ConformerLang } from './conformer-model';

export type SttModelId = string;

export interface SttModel {
  id: SttModelId;
  label: string;
  size: string;
  langs: Lang[];
  /** Too slow without a graphics card. */
  gpuOnly: boolean;
  /** Who trained it. Shown to the invigilator. */
  source: string;
}

/**
 * A short text in the language's own script. Whisper reads it as "what came before", so it writes
 * the answer in that script (without it, Telugu came out in Latin letters). Never written in the answer.
 */
export const SCRIPT_PROMPT: Record<Lang, string> = {
  en: '',
  hi: 'नमस्ते। मेरा नाम राम है। यह हिंदी परीक्षा है।',
  kn: 'ನಮಸ್ಕಾರ. ನನ್ನ ಹೆಸರು ರಾಮು. ಇದು ಕನ್ನಡ ಪರೀಕ್ಷೆ.',
  ta: 'வணக்கம். என் பெயர் ராமு. இது தமிழ் தேர்வு.',
  te: 'నమస్కారం. నా పేరు రాము. ఇది తెలుగు పరీక్ష.',
};

/** NVIDIA Parakeet is not a Whisper model. It has its own worker (parakeet.worker.ts). */
export const PARAKEET_MODEL = 'istupakov/parakeet-tdt-0.6b-v2-onnx';
export const isParakeet = (id: SttModelId) => id === PARAKEET_MODEL;

/** AI4Bharat IndicConformer is not a Whisper model either. It has its own worker (conformer.worker.ts). One model per language. */
const CONFORMER_PREFIX = 'ai4bharat/indicconformer-';
export const conformerId = (lang: ConformerLang): SttModelId => CONFORMER_PREFIX + lang;
export const isConformer = (id: SttModelId) => conformerLang(id) !== null;
/** The language of an IndicConformer model id, or null when the id is not one. */
export function conformerLang(id: SttModelId): ConformerLang | null {
  if (!id.startsWith(CONFORMER_PREFIX)) return null;
  const lang = id.slice(CONFORMER_PREFIX.length);
  return (CONFORMER_LANGS as readonly string[]).includes(lang) ? (lang as ConformerLang) : null;
}

const CONFORMER_SOURCE = 'AI4Bharat IndicConformer, MIT (int8 export by parismitaglobalsolutions, Apache-2.0)';

/**
 * Open-source speech models that run in the browser. The Indian-language models are
 * Whisper fine-tunes trained on Indian speech (IIT Madras Speech Lab, vasista22), so they
 * understand Indian accents and names much better than the English-only models.
 */
export const STT_MODELS: SttModel[] = [
  { id: 'scribeless/whisper-telugu-base', label: 'Whisper base Telugu (trained on Telugu speech; fast)', size: 'about 160 MB', langs: ['te'], gpuOnly: false, source: 'vasista22 / IIT Madras, Apache-2.0 (converted for the browser; served by this site)' },
  { id: 'onnx-community/whisper-large-v3-turbo', label: 'Whisper large v3 turbo (slow; needs a graphics card)', size: 'about 570 MB', langs: ['en', 'hi', 'kn', 'ta', 'te'], gpuOnly: true, source: 'OpenAI Whisper, MIT' },
  { id: 'onnx-community/whisper-hindi-small-ONNX', label: 'Whisper small Hindi (trained on Indian Hindi speech)', size: 'about 250 MB', langs: ['hi'], gpuOnly: false, source: 'vasista22 / IIT Madras, Apache-2.0' },
  { id: 'onnx-community/whisper-kannada-base-ONNX', label: 'Whisper base Kannada (trained on Kannada speech)', size: 'about 140 MB', langs: ['kn'], gpuOnly: false, source: 'vasista22 / IIT Madras, Apache-2.0' },
  { id: 'onnx-community/whisper-small', label: 'Whisper small multilingual (fast; good for Tamil)', size: 'about 250 MB', langs: ['en', 'hi', 'kn', 'ta', 'te'], gpuOnly: false, source: 'OpenAI Whisper, MIT' },
  { id: conformerId('hi'), label: 'IndicConformer Hindi (AI4Bharat; accurate, fast on the processor)', size: 'about 200 MB', langs: ['hi'], gpuOnly: false, source: CONFORMER_SOURCE },
  { id: conformerId('kn'), label: 'IndicConformer Kannada (AI4Bharat; accurate, fast on the processor)', size: 'about 200 MB', langs: ['kn'], gpuOnly: false, source: CONFORMER_SOURCE },
  { id: conformerId('ta'), label: 'IndicConformer Tamil (AI4Bharat; accurate, fast on the processor)', size: 'about 200 MB', langs: ['ta'], gpuOnly: false, source: CONFORMER_SOURCE },
  { id: conformerId('te'), label: 'IndicConformer Telugu (AI4Bharat; accurate, fast on the processor)', size: 'about 200 MB', langs: ['te'], gpuOnly: false, source: CONFORMER_SOURCE },
  { id: PARAKEET_MODEL, label: 'Parakeet TDT 0.6B (English; accurate and fast on the processor)', size: 'about 670 MB', langs: ['en'], gpuOnly: false, source: 'NVIDIA Parakeet, CC-BY-4.0' },
  { id: 'onnx-community/whisper-small.en', label: 'Whisper small English (fast; Indian names helped by a prompt)', size: 'about 250 MB', langs: ['en'], gpuOnly: false, source: 'OpenAI Whisper, MIT' },
  { id: 'onnx-community/whisper-base.en', label: 'Whisper base English-only (fast, weak on accents)', size: 'about 140 MB', langs: ['en'], gpuOnly: false, source: 'OpenAI Whisper, MIT' },
];

/** Models that this site serves itself (no browser-ready copy exists on Hugging Face). */
export const LOCAL_TELUGU = 'scribeless/whisper-telugu-base';
export const isLocalModel = (id: SttModelId) => id.startsWith('scribeless/');

/** Best default model for a language, with or without a graphics card. */
export function defaultSttModel(lang: Lang, _gpu: boolean): SttModelId {
  if (lang === 'hi') return 'onnx-community/whisper-hindi-small-ONNX';
  if (lang === 'kn') return 'onnx-community/whisper-kannada-base-ONNX';
  if (lang === 'en') return 'onnx-community/whisper-small.en';
  // Tested: the Telugu fine-tune is exact and fast on the processor. Small multilingual wrote Latin letters.
  if (lang === 'te') return LOCAL_TELUGU;
  // Tested on FLEURS: IndicConformer Tamil has a word error rate of 22.7%. Whisper small has 74.8%.
  if (lang === 'ta') return conformerId('ta');
  return 'onnx-community/whisper-small';
}

export const modelsFor = (lang: Lang) => STT_MODELS.filter((m) => m.langs.includes(lang));

export type SttRequest =
  | { type: 'load'; model: SttModelId; preferGpu: boolean }
  | { type: 'transcribe'; id: number; audio: Float32Array; lang: string; prompt?: string };

export type SttResponse =
  | { type: 'progress'; loaded: number; total: number }
  | { type: 'ready'; model: SttModelId; device: 'webgpu' | 'wasm' }
  /** `warnings` is optional. 'unclear-part' means a part could not be decoded cleanly; the text may miss words. */
  /**
   * `alt` is the same audio decoded with no context prompt. Only for a short English text from a prompted decode:
   * Whisper can copy a short take from the prompt ("x", "1") instead of hearing it ("remove that").
   */
  | { type: 'result'; id: number; text: string; ms: number; warnings?: SttWarning[]; alt?: string }
  | { type: 'error'; id?: number; message: string };

export type SttWarning = 'unclear-part';

export type TtsRequest =
  | { type: 'load'; preferGpu: boolean; voice?: string }
  | { type: 'speak'; id: number; text: string; voice: string; speed: number };

export type TtsResponse =
  | { type: 'progress'; loaded: number; total: number }
  | { type: 'ready'; device: 'webgpu' | 'wasm' }
  | { type: 'chunk'; id: number; audio: Float32Array; sampleRate: number; /** Seconds of silence after this chunk, at normal speed. */ pause?: number }
  | { type: 'done'; id: number }
  | { type: 'error'; id?: number; message: string };

/** MMS-TTS (Meta, open weights) voices for Indian languages. They run in the browser. */
export const MMS_MODELS: Partial<Record<Lang, string>> = {
  hi: 'Xenova/mms-tts-hin',
  kn: 'onnx-community/mms-tts-kan-ONNX',
  ta: 'payam1394/traxlate-mms-tts-tam',
  te: 'ravivarmapatturi/vayyuedge-mms-tts-tel-onnx',
};

export type MmsRequest = { type: 'load'; lang: Lang } | { type: 'speak'; id: number; lang: Lang; text: string };
export type MmsResponse =
  | { type: 'progress'; loaded: number; total: number }
  | { type: 'ready'; lang: Lang }
  | { type: 'audio'; id: number; audio: Float32Array; sampleRate: number }
  | { type: 'error'; id?: number; message: string };
