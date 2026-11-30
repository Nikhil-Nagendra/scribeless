// One shared instance of each voice part for the whole app.
import { Earcons, Speaker, SttClient } from './engine';
import { Recorder } from './recorder';
import type { SttModelId } from './types';

export const recorder = new Recorder();
export const earcons = new Earcons();
export const speaker = new Speaker();
let stt: SttClient | null = null;
export function getStt(): SttClient {
  if (!stt) stt = new SttClient();
  return stt;
}

export interface Settings {
  sttModel: SttModelId;
  preferGpu: boolean;
  ttsEngine: 'kokoro' | 'system';
  voice: string;
  rate: number;
  readBackEach: boolean;
  voiceCommands: boolean;
  largeText: boolean;
}

export const KOKORO_VOICES: { id: string; label: string }[] = [
  { id: 'af_heart', label: 'Heart (US English, female)' },
  { id: 'af_bella', label: 'Bella (US English, female)' },
  { id: 'am_michael', label: 'Michael (US English, male)' },
  { id: 'bf_emma', label: 'Emma (UK English, female)' },
  { id: 'bm_george', label: 'George (UK English, male)' },
];

const KEY = 'scribeless.settings.v1';

export function hasWebGpu(): boolean {
  return typeof navigator !== 'undefined' && 'gpu' in navigator;
}

export function defaultSettings(): Settings {
  return {
    sttModel: hasWebGpu() ? 'onnx-community/whisper-small.en' : 'onnx-community/whisper-base.en',
    preferGpu: true,
    // Kokoro is fast on a GPU. On the processor it is slow, so use the system voice.
    ttsEngine: hasWebGpu() ? 'kokoro' : 'system',
    voice: 'af_heart',
    rate: 1,
    readBackEach: true,
    voiceCommands: true,
    largeText: false,
  };
}

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...defaultSettings(), ...(JSON.parse(raw) as Partial<Settings>) };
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
