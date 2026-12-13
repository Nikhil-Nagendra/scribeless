// Start downloading the models for the chosen language when a page opens, so Start is fast.
import { useEffect, useState } from 'react';
import { getStt, speaker, type Settings } from '../voice/instance';
import { preload } from '../voice/loader';
import type { Progress } from '../voice/engine';

export function usePreload(settings: Settings) {
  const [prog, setProg] = useState<Progress | null>(null);
  const [voiceProg, setVoiceProg] = useState<Progress | null>(null);
  useEffect(() => {
    const t = setTimeout(() => {
      getStt().onProgress = setProg;
      speaker.onProgress = setVoiceProg;
      setVoiceProg(null);
      preload(settings);
    }, 400);
    return () => clearTimeout(t);
  }, [settings.lang, settings.preferGpu, settings.ttsEngine, settings.indicVoice, settings.sttModels, settings.provider]); // eslint-disable-line react-hooks/exhaustive-deps
  return { prog, voiceProg };
}
