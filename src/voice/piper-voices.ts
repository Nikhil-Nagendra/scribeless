// The Piper voice table and its pure helpers. No browser code, so tests can import it.
import type { Lang } from '../lib/i18n';

export type PiperVoiceId = 'en-in' | 'hi' | 'kn' | 'ta' | 'te';

export interface PiperVoice {
  id: PiperVoiceId;
  /** Folder URL. The model file and its .json file are in it. */
  base: string;
  /** File name, without .onnx. */
  file: string;
  /** Download size of the model, in MB. */
  sizeMb: number;
  licence: string;
  /** Speaker name for a model with many speakers. It must be a female speaker. */
  speaker?: string;
}

const RHASSPY = 'https://huggingface.co/rhasspy/piper-voices/resolve/main/';

export const PIPER_VOICES: Record<PiperVoiceId, PiperVoice> = {
  'en-in': {
    id: 'en-in',
    base: 'https://huggingface.co/navgurukul-ai-labs/text-to-speech-en-IN-piper/resolve/main/',
    file: 'en_IN-dataset=spicor-english-base=ljspeech-epochs=1089',
    sizeMb: 64,
    licence: 'AGPL-3.0',
  },
  // CC-BY-NC-SA-4.0: non-commercial use only.
  hi: { id: 'hi', base: `${RHASSPY}hi/hi_IN/priyamvada/medium/`, file: 'hi_IN-priyamvada-medium', sizeMb: 64, licence: 'CC-BY-NC-SA-4.0' },
  // OpenSLR 79. "knf_" speakers are female.
  kn: { id: 'kn', base: `${RHASSPY}kn/kn_IN/google/medium/`, file: 'kn_IN-google-medium', sizeMb: 77, licence: 'CC-BY-SA-4.0', speaker: 'knf_09696' },
  // OpenSLR 65. "taf_" speakers are female.
  ta: { id: 'ta', base: `${RHASSPY}ta/ta_IN/google/medium/`, file: 'ta_IN-google-medium', sizeMb: 77, licence: 'CC-BY-SA-4.0', speaker: 'taf_04125' },
  te: { id: 'te', base: `${RHASSPY}te/te_IN/padmavathi/medium/`, file: 'te_IN-padmavathi-medium', sizeMb: 64, licence: 'CC-BY-4.0' },
};

export const piperModelUrl = (v: PiperVoice) => `${v.base}${v.file}.onnx`;
export const piperConfigUrl = (v: PiperVoice) => `${v.base}${v.file}.onnx.json`;

/** The Piper voice for an Indian language. English has its own engine, so it gives null. */
export function piperVoiceForLang(lang: Lang): PiperVoice | null {
  return lang === 'en' ? null : (PIPER_VOICES[lang as PiperVoiceId] ?? null);
}

/** Read a saved voice name. A name that this version does not know gives null. */
export function asPiperVoiceId(v: unknown): PiperVoiceId | null {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(PIPER_VOICES, v) ? (v as PiperVoiceId) : null;
}

/** One short line for the setup page: size and licence. */
export function piperHint(lang: Lang): string {
  const v = piperVoiceForLang(lang);
  if (!v) return 'Piper is for Hindi, Kannada, Tamil and Telugu.';
  const nc = v.licence.includes('-NC-') ? ' For non-commercial use only.' : '';
  return `Piper voice: downloads about ${v.sizeMb} MB the first time. Licence ${v.licence}.${nc}`;
}

/**
 * The speaker number for a model. A model with one speaker has an empty map, so it gives null.
 * With many speakers: the named speaker, or else the first female speaker (name has "f_" after the language code).
 */
export function pickSpeakerId(map: Record<string, number> | undefined, preferred?: string): number | null {
  const names = Object.keys(map ?? {});
  if (!map || names.length === 0) return null;
  if (preferred && preferred in map) return map[preferred];
  const female = names.find((n) => /^[a-z]{2,3}f_/.test(n));
  return female !== undefined ? map[female] : map[names[0]];
}

/**
 * The value of the "sid" input, or null when the model has no such input.
 * A model with many speakers needs it. A model with one speaker does not have it.
 */
export function speakerFeed(inputNames: readonly string[], sid: number | null): bigint[] | null {
  if (!inputNames.includes('sid')) return null;
  return [BigInt(sid ?? 0)];
}
