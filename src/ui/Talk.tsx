// The screen between the student page and the exam. It shows and says the exam details
// (language, paper, time, number of questions) while the voice loads, offers a short guide
// with practice, then the exam starts. Ctrl skips the rest (the guide too) and starts the exam
// as soon as the voice is ready.
import { useEffect, useRef, useState } from 'react';
import { t, langInfo, timeOfDay, type Lang, type MsgKey } from '../lib/i18n';
import { COMMAND_SAY, COMMANDS, matchCommand } from '../lib/commands';
import { readReply } from '../lib/confirm';
import { formatTranscript } from '../lib/math';
import { turns, type HearOptions } from '../voice/converse';
import { recorder, speaker, sttModelFor, live, usesSarvam, type Settings } from '../voice/instance';
import { modelsFor } from '../voice/types';
import { LoadCard } from './LoadCard';
import { loadVoices } from '../voice/loader';
import { useTurnKeys } from './useTurnKeys';
import { speakPieces } from './speech';
import { Chat, StatusLight, type Line, type TurnState } from './Chat';
import { ui } from '../lib/ui-text';
import type { Exam } from '../exam/types';
import { enterExamLock, fullscreenWorks, isFullscreen } from './fullscreen';
import { allowedMinutes, examTime } from '../exam/time';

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
  // Out of full screen or hidden: the guide stops and waits. It goes on when full screen is back.
  const [paused, setPaused] = useState(false);
  const who = student;
  const props = useRef({ settings, onSettings, onDone });
  props.current = { settings, onSettings, onDone };

  // Ctrl on this screen: stop talking, skip the guide, and start the exam when the voice is ready.
  const skipRef = useRef<() => boolean>(() => false);
  useTurnKeys(undefined, () => skipRef.current());

  useEffect(() => {
    let alive = true;
    let skipped = false;
    let removeListeners = () => undefined as void;
    skipRef.current = () => {
      if (!skipped) {
        skipped = true;
        speaker.stop();
        turns.cancel();
      }
      return true;
    };
    turns.onState = setState;
    recorder.onLevel = setLevel;
    const L = (): Lang => live.settings.lang;
    const log = (l: Line) => setLines((x) => [...x.slice(-40), l]);
    const go = () => alive && !skipped;

    // Pause. Leaving full screen (or hiding the page) stops the voice and the microphone at once.
    let isPaused = false;
    let wake: (() => void)[] = [];
    const out = () => (fullscreenWorks() && !isFullscreen()) || document.hidden;
    const check = () => {
      if (!alive) return;
      if (out() && !isPaused) {
        isPaused = true;
        setPaused(true);
        speaker.stop();
        turns.cancel();
      } else if (!out() && isPaused) {
        isPaused = false;
        setPaused(false);
        speaker.stop();
        const w = wake;
        wake = [];
        for (const f of w) f();
      }
    };
    /** While paused: say how to go back (again every 30 seconds), wait, then say that the guide goes on. */
    const waitBack = async () => {
      while (alive && isPaused) {
        log({ who: 'app', text: t(L(), 'pausedOutside') });
        await turns.say(t(L(), 'pausedOutside'));
        if (!isPaused) break;
        await Promise.race([new Promise<void>((r) => wake.push(r)), new Promise((r) => setTimeout(r, 30000))]);
      }
      if (alive) await turns.say(t(L(), 'resumed'));
    };
    const onGesture = () => {
      if (alive && fullscreenWorks() && !isFullscreen()) void enterExamLock();
    };
    document.addEventListener('fullscreenchange', check);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('keydown', onGesture, true);
    window.addEventListener('pointerdown', onGesture, true);
    // The student page asked for full screen a moment ago. Give it time before pausing.
    const first = setTimeout(check, 1500);
    removeListeners = () => {
      clearTimeout(first);
      document.removeEventListener('fullscreenchange', check);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('keydown', onGesture, true);
      window.removeEventListener('pointerdown', onGesture, true);
    };

    /** Say a line. Nothing is said after Ctrl, except with `always` (the loading messages). A pause cuts it; it is said again after. */
    const say = async (text: string, always = false) => {
      for (;;) {
        if (isPaused) await waitBack();
        if (!alive || (skipped && !always)) return;
        log({ who: 'app', text });
        await turns.say(text);
        if (!isPaused) return;
      }
    };
    const sayK = (k: MsgKey, v?: Record<string, string | number>, always = false) => say(t(L(), k, v), always);
    const hear = async (o: HearOptions = {}): Promise<Awaited<ReturnType<typeof turns.hear>>> => {
      if (isPaused) await waitBack();
      if (!go()) return null;
      const h = await turns.hear(o);
      // The pause stopped the microphone: listen again after it.
      if (!h && isPaused) return hear(o);
      if (h?.text) log({ who: 'you', text: h.text });
      return go() ? h : null;
    };
    const askK = async (k: MsgKey, v?: Record<string, string | number>, o?: HearOptions) => {
      await sayK(k, v);
      return hear(o);
    };

    /** Optional guide, with practice. Ctrl ends it at any point. */
    async function guide() {
      const g = await askK('guideOffer', undefined, { silenceMs: 1200 });
      if (!g?.text || readReply(g.text, () => null).kind === 'no') return;
      await sayK('guideSkip');
      await sayK('guideHow');
      await sayK('guideCommands');
      await sayK('guideFix');
      if (L() === 'en') await sayK('guideMaths');
      const p = await askK('guidePracticeAnswer');
      if (p?.text) {
        const f = formatTranscript(p.text, 'text');
        await say(`${t(L(), 'wrote')} ${speakPieces(f.pieces)}`);
      }
      for (let i = 0; i < 2 && go(); i++) {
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
      await sayK('examDetails', { title: exam.title, n: exam.questions.length });
      // Say the time up front, with the compensatory time when it is on.
      const tm = examTime(exam, live.settings.compensatoryTime);
      if (tm.extraMinutes) await sayK('examTimeExtra', { min: tm.durationMinutes, extra: tm.extraMinutes, total: allowedMinutes(tm) });
      else await sayK('examTime', { min: tm.durationMinutes });
      // The admin chose "commands only with Ctrl": tell the student how to give a command.
      if (live.settings.ctrlCommands) await sayK('ctrlCommands');
      if (!alive) return;
      // With Sarvam there is no big download, so do not say "loading".
      if (!done && !usesSarvam(live.settings)) {
        await sayK('loading', undefined, true);
        await ready;
        if (!alive) return;
        await sayK('ready', undefined, true);
      } else await ready;
      if (!alive) return;

      await guide();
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
      removeListeners();
      alive = false;
      skipRef.current = () => false;
      turns.cancel();
      turns.onState = null;
      recorder.onLevel = null;
      speaker.stop();
    };
    // Run once.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const tm = examTime(exam, settings.compensatoryTime);
  const timeShown = tm.extraMinutes
    ? `${tm.durationMinutes} + ${tm.extraMinutes} extra = ${allowedMinutes(tm)} minutes`
    : `${tm.durationMinutes} minutes`;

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
          <dd>{timeShown}</dd>
        </div>
        <div>
          <dt>Questions</dt>
          <dd>{exam.questions.length}</dd>
        </div>
      </dl>
      {paused && (
        <div className="exam-lock" role="alertdialog" aria-modal="true" aria-labelledby="talk-lock-title">
          <h2 id="talk-lock-title">{ui(settings.lang, 'lockTitle')}</h2>
          <p>{t(settings.lang, 'pausedOutside')}</p>
          <button autoFocus onClick={() => void enterExamLock()}>
            {ui(settings.lang, 'lockBack')}
          </button>
        </div>
      )}
      <StatusLight state={state} level={level} lang={settings.lang} />
      {loading !== null && (
        <LoadCard
          title="Loading the voice"
          percent={loading}
          model={modelsFor(settings.lang).find((m) => m.id === sttModelFor(settings, settings.lang))?.label}
          status="Please wait. The app talks to the student while it loads."
        />
      )}
      <p className="hint" lang="en">Roll number {who.candidate}. The exam starts on its own. Press Ctrl to skip the guide and start the exam.</p>
      <Chat lines={lines} you={ui(settings.lang, 'you')} />
      <details className="helper" lang={settings.lang}>
        <summary>{ui(settings.lang, 'talkHelper')}</summary>
        <p className="hint">{ui(settings.lang, 'talkHint')}</p>
        <button onClick={() => props.current.onDone(who)}>{ui(settings.lang, 'skip')}</button>
      </details>
    </main>
  );
}
