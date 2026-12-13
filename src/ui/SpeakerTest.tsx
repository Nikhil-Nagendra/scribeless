// Speaker test on the admin page. Speaks a sample with the voice the student will hear
// (Sarvam or the local voice, in the student's language), then plays the "your turn" sound.
import { useEffect, useId, useState } from 'react';
import { t, langInfo, type Lang } from '../lib/i18n';
import { earcons, speaker } from '../voice/instance';
import { saveTestRun } from '../store/exam-folder';

export function SpeakerTest({ lang, voiceName }: { lang: Lang; voiceName: string }) {
  const id = useId();
  const [playing, setPlaying] = useState(false);
  const [status, setStatus] = useState('');

  useEffect(() => () => speaker.stop(), []);

  async function play() {
    if (playing) {
      speaker.stop();
      return;
    }
    setPlaying(true);
    setStatus(`Playing a sample in ${langInfo(lang).name} with ${voiceName}…`);
    try {
      await speaker.say(t(lang, 'welcome'));
      await new Promise((r) => setTimeout(r, 300));
      earcons.listening();
      const msg = 'Done. You should have heard the voice, then a high "ting" (the sound that means "speak now"). If not, check the volume and the speaker.';
      setStatus(msg);
      const saved = await saveTestRun('speaker', { result: 'played', language: lang, voice: voiceName, text: t(lang, 'welcome') });
      if (saved) setStatus(`${msg} Saved in "${saved}".`);
    } catch (e) {
      const msg = `The speaker test failed: ${(e as Error).message || e}`;
      setStatus(msg);
      void saveTestRun('speaker', { result: 'failed', language: lang, voice: voiceName, error: String((e as Error).message || e) });
    } finally {
      setPlaying(false);
    }
  }

  return (
    <div className="group" role="group" aria-labelledby={`${id}-h`}>
      <h3 id={`${id}-h`}>Speaker</h3>
      <p className="hint">Use the speaker or headset the student will use. Set the volume so the student hears it clearly.</p>
      <button type="button" onClick={() => void play()} aria-describedby={`${id}-s`}>
        {playing ? 'Stop' : 'Test speaker'}
      </button>
      <p className="mic-status" id={`${id}-s`} role="status" aria-live="polite">
        {status}
      </p>
    </div>
  );
}
