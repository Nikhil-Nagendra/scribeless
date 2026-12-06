// The English voice choices. Pure data and helpers; no browser code, so tests can import it.

export type TtsEngine = 'kokoro' | 'kokoro-in' | 'piper-in' | 'system';

/** Kokoro Hindi voice. It speaks English text with an Indian accent. */
export const KOKORO_INDIAN_VOICE = 'hf_alpha';
/** The default English voice. Every fallback ends here. */
export const KOKORO_DEFAULT_VOICE = 'af_heart';

export interface EngineOption {
  id: TtsEngine;
  label: string;
  /** One short line under the list. */
  hint: string;
}

export const TTS_ENGINES: EngineOption[] = [
  { id: 'kokoro', label: 'Kokoro (American, default)', hint: 'Natural voice. Downloads about 90 MB the first time. Licence Apache-2.0.' },
  {
    id: 'kokoro-in',
    label: 'Kokoro Indian English (Hindi voice)',
    hint: 'A Hindi voice that speaks English with an Indian accent. Downloads about 90 MB the first time. Licence Apache-2.0.',
  },
  { id: 'piper-in', label: 'Piper Indian English', hint: 'Indian English voice. Downloads about 64 MB the first time. Licence AGPL-3.0.' },
  { id: 'system', label: 'System voice', hint: 'Uses the voice of this device. No download. The voice may not be Indian English.' },
];

/** Read a saved engine name. A name that this version does not know gives the default. */
export function normalizeEngine(v: unknown): TtsEngine {
  return TTS_ENGINES.some((e) => e.id === v) ? (v as TtsEngine) : 'kokoro';
}
