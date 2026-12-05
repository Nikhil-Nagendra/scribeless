// Load the voice models for one language. Speech-to-text is required. Voices fall back to the system voice.
import { getStt, recorder, speaker, sttModelFor, type Settings } from './instance';
import { hasSystemVoice, type Progress } from './engine';

export interface LoadReport {
  stt: string;
  device: string;
  englishVoice: 'kokoro' | 'system';
  indicVoice: 'auto' | 'mms' | 'system' | 'sarvam' | null;
}

/** Start downloads early (when the page opens), so Start is fast. No microphone needed. */
export function preload(s: Settings) {
  const t0 = performance.now();
  getStt()
    .load(sttModelFor(s, s.lang), s.preferGpu)
    // Load time, for checking cold (download) against warm (saved) starts: performance.getEntriesByName('scribeless:stt-load').
    .then(() => performance.measure('scribeless:stt-load', { start: t0 }))
    .catch(() => undefined);
  if (s.ttsEngine === 'kokoro') speaker.loadKokoro(s.preferGpu).catch(() => undefined);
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
  stt.onProgress = onProgress;
  const model = sttModelFor(s, s.lang);
  if (s.ttsEngine === 'kokoro') {
    speaker.loadKokoro(s.preferGpu).catch(() => {
      speaker.engine = 'system';
    });
  }
  // Voices list can be empty until the browser loads it.
  if ('speechSynthesis' in window && !window.speechSynthesis.getVoices().length) {
    await new Promise((r) => {
      window.speechSynthesis.addEventListener('voiceschanged', r, { once: true });
      setTimeout(r, 800);
    });
  }
  const needMms = s.indicVoice === 'mms' || (s.indicVoice === 'auto' && !hasSystemVoice(s.lang)) || s.indicVoice === 'sarvam';
  if (s.lang !== 'en' && needMms) {
    speaker.loadMms(s.lang).catch((e) => {
      console.warn('MMS voice failed', e);
      speaker.indicEngine = 'system';
    });
  }
  await stt.load(model, s.preferGpu);
  return { stt: model, device: stt.device ?? 'wasm', englishVoice: s.ttsEngine, indicVoice: s.lang === 'en' ? null : s.indicVoice };
}
