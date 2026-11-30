// Spoken sign-in. The app asks; the student answers by voice. No keys needed.
// Language -> name -> roll number -> optional guide with practice -> "say start".
import { useEffect, useRef, useState } from 'react';
import { t, langInfo, matchLanguage, type Lang, type MsgKey } from '../lib/i18n';
import { COMMAND_SAY, COMMANDS, matchCommand } from '../lib/commands';
import { cleanCandidate, cleanName, spelledName } from '../lib/fields';
import { formatTranscript } from '../lib/math';
import { turns, type HearOptions } from '../voice/converse';
import { live, recorder, speaker, sttModelFor, type Settings } from '../voice/instance';
import { modelsFor } from '../voice/types';
import { LoadCard } from './LoadCard';
import { loadVoices } from '../voice/loader';
import { useTurnKeys } from './useTurnKeys';
import { speakPieces } from './speech';
import { Chat, StatusLight, type Line, type TurnState } from './Chat';
import type { Exam } from '../exam/types';

interface Props {
  exam: Exam;
  settings: Settings;
  onSettings: (s: Settings) => void;
  student: { name: string; candidate: string };
  onDone: (student: { name: string; candidate: string }) => void;
}

// Whisper spells Indian names better when it sees some first.
const NAME_PROMPT = 'My name is Sagar. My name is Priya Lakshmi. My name is Venkatesh. My name is Mohammed Irfan. My name is Harpreet Kaur. My name is Ananya.';
const LANG_PROMPT = 'English. Hindi. Kannada. Tamil. Telugu. हिंदी. ಕನ್ನಡ. தமிழ். తెలుగు.';

const yesNo = (text: string): boolean | null => {
  const c = matchCommand(text)?.command;
  return c === 'yes' ? true : c === 'no' ? false : null;
};
const spell = (s: string) => s.split('').join(' ');

export function Talk({ exam, settings, onSettings, student, onDone }: Props) {
  const [lines, setLines] = useState<Line[]>([]);
  const [state, setState] = useState<TurnState>('idle');
  const [level, setLevel] = useState(0);
  const [loading, setLoading] = useState<number | null>(null);
  const [who, setWho] = useState(student);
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

    async function switchLang(lang: Lang) {
      const s = { ...live.settings, lang };
      live.settings = s;
      speaker.lang = lang;
      props.current.onSettings(s);
      await sayK('loading');
      setLoading(0);
      try {
        await loadVoices(s, (p) => setLoading(p.total ? Math.round((p.loaded / p.total) * 100) : 0));
      } finally {
        setLoading(null);
      }
      await sayK('ready');
    }

    /** Ask, confirm with yes/no, and retry. The student can also just say the value again. */
    async function askValue(o: {
      first: string;
      ask: MsgKey;
      again: MsgKey;
      confirm: MsgKey;
      clean: (raw: string) => string;
      show: (v: string) => string;
      spellKey?: MsgKey;
      spell?: (raw: string) => string | null;
      hear: HearOptions;
    }): Promise<string> {
      let value = o.first;
      for (let tries = 0; tries < 6 && alive; tries++) {
        if (!value) {
          const useSpell = tries >= 3 && o.spellKey;
          const h = await askK(useSpell ? o.spellKey! : tries ? o.again : o.ask, undefined, o.hear);
          if (!h?.text) continue;
          value = (useSpell && o.spell?.(h.text)) || o.clean(h.text);
          if (!value) {
            await sayK('notUnderstood');
            continue;
          }
        }
        const c = await askK(o.confirm, { [o.confirm === 'confirmName' ? 'name' : 'code']: o.show(value) }, { ...o.hear, silenceMs: 1200 });
        if (!c?.text) continue;
        const yn = yesNo(c.text);
        if (yn === true) return value;
        if (yn === false) value = '';
        else value = (o.spell?.(c.text) ?? null) || o.clean(c.text); // They said the value again.
      }
      return value;
    }

    async function run() {
      speaker.lang = L();
      // Load speech-to-text while the welcome plays. Usually it is ready before the welcome ends.
      const ready = loadVoices(live.settings, (p) => setLoading(p.total ? Math.round((p.loaded / p.total) * 100) : 0));
      let done = false;
      ready.finally(() => {
        done = true;
        setLoading(null);
      });
      await sayK('welcome');
      if (!done) {
        await sayK('loading');
        await ready;
        if (!alive) return;
        await sayK('ready');
      } else await ready;

      if (props.current.settings.askLanguage) {
        for (let i = 0; i < 3 && alive; i++) {
          const h = await askK('askLanguage', undefined, { prompt: LANG_PROMPT, silenceMs: 1200, keyterms: ['English', 'Hindi', 'Kannada', 'Tamil', 'Telugu'] });
          if (!h?.text) continue;
          const lang = matchLanguage(h.text) ?? (yesNo(h.text) ? L() : null);
          if (!lang) {
            await sayK('notUnderstood');
            continue;
          }
          if (lang !== L()) await switchLang(lang);
          await sayK('languageSet', { lang: langInfo(lang).native });
          break;
        }
      }
      if (!alive) return;

      const name = await askValue({
        first: student.name,
        ask: 'askName',
        again: 'askNameAgain',
        confirm: 'confirmName',
        clean: cleanName,
        show: (v) => v,
        spellKey: 'askSpellName',
        spell: spelledName,
        hear: { prompt: NAME_PROMPT, silenceMs: 1400, keyterms: student.name ? [student.name] : [] },
      });
      setWho((w) => ({ ...w, name }));
      if (!alive) return;
      const candidate = await askValue({
        first: student.candidate,
        ask: 'askCandidate',
        again: 'noNumber',
        confirm: 'confirmCandidate',
        clean: cleanCandidate,
        show: spell,
        hear: { prompt: 'My roll number is 1 2 3 4 5 6.', silenceMs: 1600 },
      });
      setWho({ name, candidate });
      if (!alive) return;
      await sayK('thanks', { name: name || '' });

      // Optional guide, with practice.
      const g = await askK('guideOffer', undefined, { silenceMs: 1200 });
      if (g?.text && yesNo(g.text) !== false) {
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
        void say(/microphone/i.test(msg) ? msg : t(L(), 'sttFailed'));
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
      <h1 id="talk-h">Sign in by voice</h1>
      <p className="hint chips">
        <span className="chip">{langInfo(settings.lang).native}</span>
        <span className="chip">{exam.title}</span>
      </p>
      <StatusLight state={state} level={level} />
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
      <Chat lines={lines} />
      <details className="helper">
        <summary>Helper controls</summary>
        <p className="hint">The student needs no keys. Optional: hold Space to answer, hold Ctrl for a command, Escape stops the voice.</p>
        <button onClick={() => props.current.onDone(who)}>Skip to the exam now</button>
      </details>
    </main>
  );
}
