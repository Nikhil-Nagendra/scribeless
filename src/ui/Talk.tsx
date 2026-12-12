// Spoken sign-in. The app asks; the student answers by voice. No keys needed.
// The helper typed the name and roll number and chose the language. The app greets the student with them,
// then offers the guide with practice, then reads the exam details and waits for "start".
import { useEffect, useRef, useState } from 'react';
import { t, langInfo, timeOfDay, type Lang, type MsgKey } from '../lib/i18n';
import { COMMAND_SAY, COMMANDS, matchCommand } from '../lib/commands';
import { readReply } from '../lib/confirm';
import { formatTranscript } from '../lib/math';
import { turns, type HearOptions } from '../voice/converse';
import { recorder, speaker, sttModelFor, live, type Settings } from '../voice/instance';
import { modelsFor } from '../voice/types';
import { LoadCard } from './LoadCard';
import { loadVoices } from '../voice/loader';
import { useTurnKeys } from './useTurnKeys';
import { speakPieces } from './speech';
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
    const hear = async (o: HearOptions = {}) => {
      const h = await turns.hear(o);
      if (h?.text) log({ who: 'you', text: h.text });
      return alive ? h : null;
    };
    const askK = async (k: MsgKey, v?: Record<string, string | number>, o?: HearOptions) => {
      await sayK(k, v);
      return alive ? hear(o) : null;
    };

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
      if (!done) {
        await sayK('loading');
        await ready;
        if (!alive) return;
        await sayK('ready');
      } else await ready;
      if (!alive) return;

      // Optional guide, with practice.
      const g = await askK('guideOffer', undefined, { silenceMs: 1200 });
      if (g?.text && readReply(g.text, () => null).kind !== 'no') {
        await sayK('guideHow');
        await sayK('guideCommands');
        await sayK('guideFix');
        if (L() === 'en') await sayK('guideMaths');
        const p = await askK('guidePracticeAnswer');
        if (p?.text) {
          const f = formatTranscript(p.text, 'text');
          await say(`${t(L(), 'wrote')} ${speakPieces(f.pieces)}`);
        }
        for (let i = 0; i < 2 && alive; i++) {
          const c = await askK(i ? 'notUnderstood' : 'guidePracticeCommand');
          const m = c?.text ? matchCommand(c.text) : null;
          if (m) {
            const phrase = COMMAND_SAY[L()]?.[m.command] ?? COMMANDS.find((x) => x.command === m.command)?.say ?? m.command;
            await sayK('guideHeardCommand', { cmd: phrase });
            break;
          }
        }
        await sayK('guideDone');
      }
      if (!alive) return;

      // Wait for "start".
      let prompt: MsgKey = 'examIntro';
      for (;;) {
        const h = await askK(prompt, { title: exam.title, n: exam.questions.length, min: exam.durationMinutes }, { silenceMs: 1200 });
        if (!alive) return;
        prompt = 'sayStart';
        if (!h?.text) continue;
        const c = matchCommand(h.text)?.command;
        if (c === 'start' || c === 'yes' || c === 'resume') break;
        if (c === 'help') await sayK('help');
      }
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
      <h1 id="talk-h">Getting ready</h1>
      <p className="hint chips">
        <span className="chip">{langInfo(settings.lang).native}</span>
        <span className="chip">{exam.title}</span>
      </p>
      <StatusLight state={state} level={level} lang={settings.lang} />
      {loading !== null && (
        <LoadCard
          title="Loading the voice"
          percent={loading}
          model={modelsFor(settings.lang).find((m) => m.id === sttModelFor(settings, settings.lang))?.label}
          status="Please wait. The app talks to the student while it loads."
        />
      )}
      <dl className="who-card">
        <dt>Name</dt>
        <dd>{who.name || 'Not yet'}</dd>
        <dt>Roll number</dt>
        <dd>{who.candidate || 'Not yet'}</dd>
      </dl>
      <Chat lines={lines} you={ui(settings.lang, 'you')} />
      <details className="helper" lang={settings.lang}>
        <summary>{ui(settings.lang, 'talkHelper')}</summary>
        <p className="hint">{ui(settings.lang, 'talkHint')}</p>
        <button onClick={() => props.current.onDone(who)}>{ui(settings.lang, 'skip')}</button>
      </details>
    </main>
  );
}
