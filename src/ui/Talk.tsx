// Spoken sign-in. The app asks; the student answers by voice. No keys needed.
// Language -> name -> roll number -> optional guide with practice -> "say start".
import { useEffect, useRef, useState } from 'react';
import { t, langInfo, matchLanguage, type Lang, type MsgKey } from '../lib/i18n';
import { COMMAND_SAY, COMMANDS, matchCommand } from '../lib/commands';
import { spellCandidate, spellName } from '../lib/fields';
import { isAffirmative, readReply } from '../lib/confirm';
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

// Whisper writes letters when the prompt shows letters.
const NAME_PROMPT = 'S A G A R. P R I Y A space L A K S H M I. V E N K A T E S H.';
const LANG_PROMPT = 'English. Hindi. Kannada. Tamil. Telugu. हिंदी. ಕನ್ನಡ. தமிழ். తెలుగు.';

// Split by visible character, so a name typed in an Indian script keeps its vowel signs.
const chars = (s: string) => Array.from(new Intl.Segmenter().segment(s), (x) => x.segment);
const commas = (s: string) => chars(s).join(', ');
/** "RAVI KUMAR" -> "R, A, V, I. K, U, M, A, R" */
const nameLetters = (name: string) => name.toUpperCase().split(' ').map(commas).join('. ');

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

    /** Ask, parse the spelled value, read it back once, and wait for yes. "No" asks again. */
    async function askValue(o: {
      first: string;
      ask: MsgKey;
      again: MsgKey;
      confirm: MsgKey;
      parse: (raw: string) => string | null;
      say: (v: string) => Record<string, string>;
      hear: HearOptions;
    }): Promise<string> {
      let value = o.first;
      let asked = false;
      for (let tries = 0; tries < 8 && alive; tries++) {
        if (!value) {
          const h = await askK(asked ? o.again : o.ask, undefined, o.hear);
          asked = true;
          if (!h?.text) continue;
          value = o.parse(h.text) ?? '';
          if (!value) continue; // The next loop says the "again" prompt.
        }
        const c = await askK(o.confirm, o.say(value), { ...o.hear, silenceMs: 1200 });
        if (!c?.text) continue;
        const r = readReply(c.text, o.parse);
        if (r.kind === 'yes') return value;
        if (r.kind === 'no') value = '';
        else if (r.kind === 'value') value = r.value;
        else await sayK('sayYesOrNo');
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
          const lang = matchLanguage(h.text) ?? (isAffirmative(h.text) ? L() : null);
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
        parse: spellName,
        say: (v) => ({ name: v, letters: nameLetters(v) }),
        hear: { prompt: NAME_PROMPT, silenceMs: 1400, keyterms: student.name ? [student.name] : [] },
      });
      setWho((w) => ({ ...w, name }));
      if (!alive) return;
      const candidate = await askValue({
        first: student.candidate,
        ask: 'askCandidate',
        again: 'noNumber',
        confirm: 'confirmCandidate',
        parse: spellCandidate,
        say: (v) => ({ code: commas(v) }),
        hear: { prompt: '1 2 3 4 5 6. A B 1 2 3.', silenceMs: 1600 },
      });
      setWho({ name, candidate });
      if (!alive) return;
      await sayK('thanks', { name: name || '' });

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
