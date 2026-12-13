// Load the voice models for one language. Speech-to-text is required. Voices fall back to the system voice.
import { getStt, recorder, speaker, sttModelFor, usesSarvam, type IndicVoice, type Settings } from './instance';
import { piperVoiceForLang } from './piper-voices';
import { hasSystemVoice, type Progress } from './engine';
import { KOKORO_DEFAULT_VOICE, KOKORO_INDIAN_VOICE, type TtsEngine } from './engines';

export interface LoadReport {
  stt: string;
  device: string;
  englishVoice: TtsEngine;
  indicVoice: IndicVoice | null;
}

/** Start downloads early (when the page opens), so Start is fast. No microphone needed. */
export function preload(s: Settings) {
  const t0 = performance.now();
  getStt()
    .load(sttModelFor(s, s.lang), s.preferGpu)
    // Load time, for checking cold (download) against warm (saved) starts: performance.getEntriesByName('scribeless:stt-load').
    .then(() => performance.measure('scribeless:stt-load', { start: t0 }))
    .catch(() => undefined);
  loadEnglish(s).catch(() => undefined);
  loadPiperIndic(s).catch(() => undefined);
}

/** Load the Piper voice for the chosen Indian language, when the helper chose Piper. If it fails, the speaker uses MMS. */
function loadPiperIndic(s: Settings): Promise<void> {
  const v = s.lang !== 'en' && s.indicVoice === 'piper' ? piperVoiceForLang(s.lang) : null;
  return v ? speaker.loadPiper(v.id) : Promise.resolve();
}

/** Load the chosen English voice. An Indian voice that fails here is replaced by Kokoro af_heart when the app speaks. */
function loadEnglish(s: Settings): Promise<void> {
  if (s.ttsEngine === 'kokoro') return speaker.loadKokoro(s.preferGpu);
  if (s.ttsEngine === 'kokoro-in') {
    // Also save the default voice file (small), so the fallback works offline.
    return speaker.loadKokoro(s.preferGpu, KOKORO_INDIAN_VOICE).then(() => speaker.loadKokoro(s.preferGpu, KOKORO_DEFAULT_VOICE));
  }
  if (s.ttsEngine === 'piper-in') return speaker.loadPiper();
  return Promise.resolve();
}

/**
 * Get ready to talk. Waits only for the microphone and speech-to-text.
 * Voices keep loading in the background; until then the system voice speaks, so there is no wait.
 */
export async function loadVoices(s: Settings, onProgress: (p: Progress) => void): Promise<LoadReport> {
  try {
    await recorder.init();
  } catch {
    throw new Error('The microphone is not available. Allow microphone access for this page, then try again.');
  }
  const stt = getStt();
  if (!usesSarvam(s)) stt.onProgress = onProgress;
  const model = sttModelFor(s, s.lang);
  // If the voice fails, the speaker uses Kokoro af_heart. The system voice is the last choice, and only if the device has one.
  loadEnglish(s).catch((e) => console.warn('English voice failed to load', e));
  loadPiperIndic(s).catch((e) => console.warn('Piper voice failed to load. MMS will speak.', e));
  // Voices list can be empty until the browser loads it.
  if ('speechSynthesis' in window && !window.speechSynthesis.getVoices().length) {
    await new Promise((r) => {
      window.speechSynthesis.addEventListener('voiceschanged', r, { once: true });
      setTimeout(r, 800);
    });
  }
  const needMms = s.indicVoice === 'mms' || (s.indicVoice === 'auto' && !hasSystemVoice(s.lang)) || usesSarvam(s);
  if (s.lang !== 'en' && needMms) {
    speaker.loadMms(s.lang).catch((e) => {
      console.warn('MMS voice failed', e);
      speaker.indicEngine = 'system';
    });
  }
  // With Sarvam, Sarvam listens. The local model loads in the background as the backup, so nobody waits for it.
  if (usesSarvam(s)) stt.load(model, s.preferGpu).catch((e) => console.warn('Local backup model failed to load', e));
  else await stt.load(model, s.preferGpu);
  return { stt: model, device: stt.device ?? 'wasm', englishVoice: s.ttsEngine, indicVoice: s.lang === 'en' ? null : s.indicVoice };
}
