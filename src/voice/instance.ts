// One shared instance of each voice part for the whole app.
import { Earcons, Speaker, SttClient } from './engine';
import { Recorder } from './recorder';
import { defaultSttModel, STT_MODELS, type SttModelId } from './types';
import { normalizeEngine, type TtsEngine } from './engines';
import type { Lang } from '../lib/i18n';

export const recorder = new Recorder();
export const earcons = new Earcons();
export const speaker = new Speaker();
let stt: SttClient | null = null;
export function getStt(): SttClient {
  if (!stt) stt = new SttClient();
  return stt;
}

/** Voice for Indian languages. */
export type IndicVoice = 'auto' | 'mms' | 'piper' | 'system' | 'sarvam';
export const INDIC_VOICES: IndicVoice[] = ['auto', 'mms', 'piper', 'system', 'sarvam'];

/** Read a saved Indian-language voice. A name that this version does not know gives 'auto'. */
export function normalizeIndicVoice(v: unknown): IndicVoice {
  return INDIC_VOICES.includes(v as IndicVoice) ? (v as IndicVoice) : 'auto';
}

export interface Settings {
  /** Language of the conversation and of the answers. */
  lang: Lang;
  /** Model per language. Empty = the best default for this device. */
  sttModels: Partial<Record<Lang, SttModelId>>;
  preferGpu: boolean;
  /** English voice engine. */
  ttsEngine: TtsEngine;
  /** Voice for Indian languages. */
  indicVoice: IndicVoice;
  /** Speech-to-text engine. Sarvam is cloud and opt-in. */
  sttEngine: 'local' | 'sarvam';
  sarvamKey: string;
  voice: string;
  rate: number;
  /** Silence (ms) that ends an answer. Longer gives more time to think. */
  pauseMs: number;
  readBackEach: boolean;
  askLanguage: boolean;
  /** Stop the voice when the student talks over it. */
  bargeIn: boolean;
  largeText: boolean;
  /** Microphone the helper chose (deviceId). Empty = the system default. */
  micId: string;
}

export const KOKORO_VOICES: { id: string; label: string }[] = [
  { id: 'af_heart', label: 'Heart (US English, female)' },
  { id: 'af_bella', label: 'Bella (US English, female)' },
  { id: 'am_michael', label: 'Michael (US English, male)' },
  { id: 'bf_emma', label: 'Emma (UK English, female)' },
  { id: 'bm_george', label: 'George (UK English, male)' },
];

const KEY = 'scribeless.settings.v2';

export function hasWebGpu(): boolean {
  return typeof navigator !== 'undefined' && 'gpu' in navigator;
}

export function defaultSettings(): Settings {
  const nav = typeof navigator !== 'undefined' ? navigator.language.slice(0, 2) : 'en';
  return {
    lang: (['hi', 'kn', 'ta', 'te'].includes(nav) ? nav : 'en') as Lang,
    sttModels: {},
    preferGpu: true,
    // Kokoro is fast on a GPU. On the processor it is slow, so use the system voice (it can be Indian English).
    ttsEngine: 'kokoro',
    indicVoice: 'auto',
    sttEngine: 'local',
    sarvamKey: '',
    voice: 'af_heart',
    rate: 1,
    pauseMs: 2000,
    readBackEach: true,
    askLanguage: true,
    bargeIn: true,
    largeText: false,
    micId: '',
  };
}

/** The model to use for a language on this device. */
export function sttModelFor(s: Settings, lang: Lang): SttModelId {
  const gpu = hasWebGpu() && s.preferGpu;
  const pick = s.sttModels[lang];
  const m = STT_MODELS.find((x) => x.id === pick && x.langs.includes(lang) && (!x.gpuOnly || gpu));
  return m ? m.id : defaultSttModel(lang, gpu);
}

/** Merge saved settings with the defaults. A saved value that this version does not know gives the default. */
export function migrateSettings(saved: Partial<Settings>): Settings {
  const s = { ...defaultSettings(), ...saved };
  s.ttsEngine = normalizeEngine(saved.ttsEngine);
  s.indicVoice = normalizeIndicVoice(saved.indicVoice);
  return s;
}

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return migrateSettings(JSON.parse(raw) as Partial<Settings>);
  } catch {
    /* use defaults */
  }
  return defaultSettings();
}

export function saveSettings(s: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

/** Settings the voice loop reads at run time. App keeps it in sync. */
export const live: { settings: Settings } = { settings: defaultSettings() };

// Open the remembered microphone. If it is not plugged in, the recorder uses the system default.
if (typeof localStorage !== 'undefined') recorder.deviceId = loadSettings().micId;
