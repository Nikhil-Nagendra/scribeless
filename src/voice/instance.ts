// One shared instance of each voice part for the whole app.
import { Earcons, Speaker, SttClient } from './engine';
import { Recorder } from './recorder';
import { defaultSttModel, STT_MODELS, type SttModelId } from './types';
import type { Lang } from '../lib/i18n';

export const recorder = new Recorder();
export const earcons = new Earcons();
export const speaker = new Speaker();
let stt: SttClient | null = null;
export function getStt(): SttClient {
  if (!stt) stt = new SttClient();
  return stt;
}

export interface Settings {
  /** Language of the conversation and of the answers. */
  lang: Lang;
  /** Model per language. Empty = the best default for this device. */
  sttModels: Partial<Record<Lang, SttModelId>>;
  preferGpu: boolean;
  /** English voice. */
  ttsEngine: 'kokoro' | 'system';
  /** Voice for Indian languages. */
  indicVoice: 'auto' | 'mms' | 'system' | 'sarvam';
  /** Speech-to-text engine. Sarvam is cloud and opt-in. */
  sttEngine: 'local' | 'sarvam';
  sarvamKey: string;
  voice: string;
  rate: number;
  /** Silence (ms) that ends an answer. Longer gives more time to think. */
  pauseMs: number;
  readBackEach: boolean;
  /** After a multiple-choice or true/false choice, go to the next question by itself. */
  autoNext: boolean;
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
/**
 * The Sarvam API key is a secret, and exam computers are shared. Keep it in sessionStorage: the browser
 * deletes it when the tab closes. All other settings stay in localStorage.
 */
const SECRET_KEY = 'scribeless.sarvamKey';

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
    autoNext: true,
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

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const mem = (): Store => {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
};
const browserStore = (name: 'localStorage' | 'sessionStorage'): Store => {
  try {
    return globalThis[name] ?? mem();
  } catch {
    return mem();
  }
};

/** Pure apart from the two stores; tested with fakes. */
export function loadSettings(local: Store = browserStore('localStorage'), session: Store = browserStore('sessionStorage')): Settings {
  let s = defaultSettings();
  try {
    const raw = local.getItem(KEY);
    if (raw) s = { ...s, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    /* use defaults */
  }
  try {
    // Older versions saved the key in localStorage. Move it; the next saveSettings removes the old copy.
    if (s.sarvamKey) session.setItem(SECRET_KEY, s.sarvamKey);
    s.sarvamKey = session.getItem(SECRET_KEY) ?? '';
  } catch {
    s.sarvamKey = '';
  }
  return s;
}

export function saveSettings(s: Settings, local: Store = browserStore('localStorage'), session: Store = browserStore('sessionStorage')) {
  try {
    local.setItem(KEY, JSON.stringify({ ...s, sarvamKey: '' }));
  } catch {
    /* ignore */
  }
  try {
    if (s.sarvamKey) session.setItem(SECRET_KEY, s.sarvamKey);
    else session.removeItem(SECRET_KEY);
  } catch {
    /* ignore */
  }
}

/** Settings the voice loop reads at run time. App keeps it in sync. */
export const live: { settings: Settings } = { settings: defaultSettings() };

// Open the remembered microphone. If it is not plugged in, the recorder uses the system default.
if (typeof localStorage !== 'undefined') recorder.deviceId = loadSettings().micId;
