// The screen between the student page and the exam. It shows and says the exam details
// (language, paper, time, number of questions) while the voice loads, then the exam starts.
import { useEffect, useRef, useState } from 'react';
import { t, langInfo, timeOfDay, type Lang, type MsgKey } from '../lib/i18n';
import { turns } from '../voice/converse';
import { recorder, speaker, sttModelFor, live, usesSarvam, type Settings } from '../voice/instance';
import { modelsFor } from '../voice/types';
import { LoadCard } from './LoadCard';
import { loadVoices } from '../voice/loader';
import { useTurnKeys } from './useTurnKeys';
import { Chat, StatusLight, type Line, type TurnState } from './Chat';
import { ui } from '../lib/ui-text';
import type { Exam } from '../exam/types';

interface Props {
  exam: Exam;
  settings: Settings;
  onSettings: (s: Settings) => void;
  student: { name: string; candidate: string };
  onDone: (student: { name: string; candidate: string }) => void;
}

// Split by visible character, so a name typed in an Indian script keeps its vowel signs.
const chars = (s: string) => Array.from(new Intl.Segmenter().segment(s), (x) => x.segment);
const commas = (s: string) => chars(s).join(', ');

export function Talk({ exam, settings, onSettings, student, onDone }: Props) {
  const [lines, setLines] = useState<Line[]>([]);
  const [state, setState] = useState<TurnState>('idle');
  const [level, setLevel] = useState(0);
  const [loading, setLoading] = useState<number | null>(null);
  const who = student;
  const props = useRef({ settings, onSettings, onDone });
  props.current = { settings, onSettings, onDone };

  useTurnKeys();

  useEffect(() => {
    let alive = true;
    turns.onState = setState;
    recorder.onLevel = setLevel;
    const L = (): Lang => live.settings.lang;
    const log = (l: Line) => setLines((x) => [...x.slice(-40), l]);
    const say = async (text: string) => {
      log({ who: 'app', text });
      if (alive) await turns.say(text);
    };
    const sayK = (k: MsgKey, v?: Record<string, string | number>) => say(t(L(), k, v));
    async function run() {
      speaker.lang = L();
      // Load speech-to-text while the welcome plays. Usually it is ready before the welcome ends.
      const ready = loadVoices(live.settings, (p) => setLoading(p.total ? Math.round((p.loaded / p.total) * 100) : 0));
      let done = false;
      ready.finally(() => {
        done = true;
        setLoading(null);
      });
      // Name and roll number were typed by the helper. Read them out; do not ask.
      const { name, candidate } = student;
      await sayK('greetStudent', { name, code: commas(candidate), time: t(L(), timeOfDay(new Date())) });
      await sayK('welcome');
      // Say the exam details while the voice loads. Then go straight to question 1; the exam screen starts the timer.
      await sayK('examDetails', { title: exam.title, n: exam.questions.length, min: exam.durationMinutes });
      // The admin chose "commands only with Ctrl": tell the student how to give a command.
      if (live.settings.ctrlCommands) await sayK('ctrlCommands');
      if (!alive) return;
      // With Sarvam there is no big download, so do not say "loading".
      if (!done && !usesSarvam(live.settings)) {
        await sayK('loading');
        await ready;
        if (!alive) return;
        await sayK('ready');
      } else await ready;
      if (!alive) return;

      props.current.onDone({ name, candidate });
    }

    // Start after a tick, so React's dev double-mount does not run the script twice.
    const timer = setTimeout(() =>
      run().catch((e) => {
        console.error(e);
        const msg = String((e as Error)?.message ?? e);
        void say(t(L(), /microphone/i.test(msg) ? 'micBlocked' : 'sttFailed'));
      }),
    );
    return () => {
      clearTimeout(timer);
      alive = false;
      turns.cancel();
      turns.onState = null;
      recorder.onLevel = null;
      speaker.stop();
    };
    // Run once.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <main className="talk" aria-labelledby="talk-h">
      <h1 id="talk-h" lang="en">{who.name ? `Hello, ${who.name}` : 'Your exam'}</h1>
      <dl className="exam-details" lang="en">
        <div>
          <dt>Language</dt>
          <dd lang={settings.lang}>{langInfo(settings.lang).native}</dd>
        </div>
        <div>
          <dt>Paper</dt>
          <dd>{exam.title}</dd>
        </div>
        <div>
          <dt>Time</dt>
          <dd>{exam.durationMinutes} minutes</dd>
        </div>
        <div>
          <dt>Questions</dt>
          <dd>{exam.questions.length}</dd>
        </div>
      </dl>
      <StatusLight state={state} level={level} lang={settings.lang} />
      {loading !== null && (
        <LoadCard
          title="Loading the voice"
          percent={loading}
          model={modelsFor(settings.lang).find((m) => m.id === sttModelFor(settings, settings.lang))?.label}
          status="Please wait. The app talks to the student while it loads."
        />
      )}
      <p className="hint" lang="en">Roll number {who.candidate}. The exam starts on its own.</p>
      <Chat lines={lines} you={ui(settings.lang, 'you')} />
      <details className="helper" lang={settings.lang}>
        <summary>{ui(settings.lang, 'talkHelper')}</summary>
        <p className="hint">{ui(settings.lang, 'talkHint')}</p>
        <button onClick={() => props.current.onDone(who)}>{ui(settings.lang, 'skip')}</button>
      </details>
    </main>
  );
}
