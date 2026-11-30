import { useCallback, useEffect, useRef, useState } from 'react';
import { formatTranscript } from '../lib/math';
import { speakPieces, speakQuestion } from './speech';
import { commandHelpText, matchCommand, type CommandMatch } from '../lib/commands';
import { takeToText } from '../voice/dictate';
import { earcons, getStt, recorder, speaker, type Settings } from '../voice/instance';
import { getAudio, putAudio, type Part, type Session } from '../store/session';
import { renderMath, renderQuestionHtml } from '../store/export';

interface Props {
  session: Session;
  settings: Settings;
  update: (fn: (s: Session) => Session) => void;
  onFinish: () => void;
  announce: (msg: string, speak?: boolean) => Promise<void>;
}

const HOLD_MS = 400;

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));

function timeLeft(s: Session, now: number) {
  return s.startedAt + s.exam.durationMinutes * 60000 - now;
}

function fmtClock(ms: number) {
  const neg = ms < 0;
  const t = Math.abs(Math.round(ms / 1000));
  const m = Math.floor(t / 60);
  const sec = t % 60;
  return `${neg ? '-' : ''}${m}:${String(sec).padStart(2, '0')}`;
}

function spokenTime(ms: number) {
  if (ms <= 0) return 'Time is up.';
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return `${m} minute${m === 1 ? '' : 's'} and ${s} second${s === 1 ? '' : 's'} left.`;
}

export function ExamScreen({ session, settings, update, onFinish, announce }: Props) {
  const [recording, setRecording] = useState<null | 'answer' | 'command'>(null);
  const [level, setLevel] = useState(0);
  const [busy, setBusy] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [confirmFinish, setConfirmFinish] = useState(false);
  const sref = useRef(session);
  sref.current = session;
  const downAt = useRef(0);
  const holding = useRef(false);
  const takeKind = useRef<null | 'answer' | 'command'>(null);
  const lastPart = useRef<Part | null>(null);
  const warned = useRef(new Set<number>());
  const rootRef = useRef<HTMLDivElement>(null);
  const audioEl = useRef<HTMLAudioElement | null>(null);

  const q = session.exam.questions[session.current];
  const parts = session.answers[q.id] ?? [];

  // Timer and time warnings.
  useEffect(() => {
    const t = setInterval(() => {
      const n = Date.now();
      setNow(n);
      const left = timeLeft(sref.current, n);
      for (const mark of [10, 5, 1, 0]) {
        if (left <= mark * 60000 && left > mark * 60000 - 5000 && !warned.current.has(mark)) {
          warned.current.add(mark);
          if (!recorder.recording) void announce(mark === 0 ? 'Time is up.' : `${mark} minute${mark === 1 ? '' : 's'} left.`, true);
        }
      }
    }, 1000);
    return () => clearInterval(t);
  }, [announce]);

  useEffect(() => {
    recorder.onLevel = (r) => setLevel(Math.min(1, r * 8));
    rootRef.current?.focus();
    return () => {
      recorder.onLevel = null;
    };
  }, []);

  const readQuestion = useCallback(() => {
    const s = sref.current;
    const qq = s.exam.questions[s.current];
    const marks = qq.marks !== undefined ? ` ${qq.marks} marks.` : '';
    void announce(`Question ${s.current + 1} of ${s.exam.questions.length}.${marks} ${speakQuestion(qq.text, qq.spoken)}`, true);
  }, [announce]);

  // Read the question when it changes.
  useEffect(() => {
    readQuestion();
  }, [session.current, readQuestion]);

  const readAnswer = () => {
    const s = sref.current;
    const qq = s.exam.questions[s.current];
    const done = (s.answers[qq.id] ?? []).filter((p) => p.status === 'done');
    if (!done.length) return void announce(`Your answer to question ${s.current + 1} is empty.`, true);
    void announce(`Your answer to question ${s.current + 1}, ${done.length} part${done.length === 1 ? '' : 's'}. ${done.map((p) => speakPieces(p.pieces)).join(' ')}`, true);
  };

  const readLast = () => {
    const s = sref.current;
    const done = (s.answers[s.exam.questions[s.current].id] ?? []).filter((p) => p.status === 'done');
    const last = done[done.length - 1];
    void announce(last ? `Last part: ${speakPieces(last.pieces)}` : 'There is no part yet.', true);
  };

  const go = (delta: number) => {
    const s = sref.current;
    const next = s.current + delta;
    if (next < 0) return void announce('This is the first question.', true);
    if (next >= s.exam.questions.length) return void announce('This is the last question. Press E to finish the exam.', true);
    update((x) => ({ ...x, current: next, log: [...x.log, { t: Date.now(), action: 'go', q: x.exam.questions[next].id }] }));
  };

  const undo = () => {
    const s = sref.current;
    const qid = s.exam.questions[s.current].id;
    const list = s.answers[qid] ?? [];
    const idx = list.map((p) => p.status).lastIndexOf('done');
    if (idx < 0) return void announce('There is nothing to remove.', true);
    const removed = list[idx];
    update((x) => ({
      ...x,
      answers: { ...x.answers, [qid]: list.filter((_, i) => i !== idx) },
      removed: { ...x.removed, [qid]: [...(x.removed[qid] ?? []), removed] },
      log: [...x.log, { t: Date.now(), action: 'remove-part', q: qid, detail: removed.raw }],
    }));
    void announce(`Removed: ${speakPieces(removed.pieces)}. Press Y to put it back.`, true);
  };

  const redo = () => {
    const s = sref.current;
    const qid = s.exam.questions[s.current].id;
    const rem = s.removed[qid] ?? [];
    const last = rem[rem.length - 1];
    if (!last) return void announce('There is nothing to put back.', true);
    update((x) => ({
      ...x,
      answers: { ...x.answers, [qid]: [...(x.answers[qid] ?? []), last] },
      removed: { ...x.removed, [qid]: rem.slice(0, -1) },
      log: [...x.log, { t: Date.now(), action: 'restore-part', q: qid, detail: last.raw }],
    }));
    void announce(`Put back: ${speakPieces(last.pieces)}`, true);
  };

  const setMode = (mode: Session['mode']) => {
    update((x) => ({ ...x, mode, log: [...x.log, { t: Date.now(), action: 'mode', detail: mode }] }));
    void announce(mode === 'math' ? 'Maths mode. All you say is written as maths.' : 'Text mode. Say "math" and "end math" around maths.', true);
  };

  const playAudio = async (p?: Part | null) => {
    const part = p ?? lastPart.current;
    if (!part) return void announce('There is no recording yet.', true);
    const blob = await getAudio(part.audioKey);
    if (!blob) return void announce('The recording is not available.', true);
    speaker.stop();
    audioEl.current?.pause();
    const a = new Audio(URL.createObjectURL(blob));
    audioEl.current = a;
    a.onended = () => URL.revokeObjectURL(a.src);
    await a.play();
  };

  const help = () =>
    void announce(
      'Hold the space bar and speak your answer. Release to stop. ' +
        'Hold the control key and speak a command. Release to stop. ' +
        commandHelpText() +
        ' You can also use keys: Q question, R answer, N next, P previous, U undo, M maths mode, T time, Escape stop, E end exam.',
      true,
    );

  const askFinish = () => {
    setConfirmFinish(true);
    void announce('Do you want to end the exam? Hold control and say "yes" to end it, or "no" to go back. You can also press E again.', true);
  };

  const runCommand = (c: CommandMatch) => {
    // A pending "end exam" question takes only yes or no.
    if (confirmFinish) {
      setConfirmFinish(false);
      if (c.command === 'yes' || c.command === 'finish') return onFinish();
      void announce('The exam continues.', true);
      if (c.command === 'no') return;
    }
    switch (c.command) {
      case 'read-answer': return readAnswer();
      case 'read-last': return readLast();
      case 'read-question': return readQuestion();
      case 'next': return go(1);
      case 'previous': return go(-1);
      case 'goto': {
        const n = (c.n ?? 0) - 1;
        if (n < 0 || n >= sref.current.exam.questions.length) return void announce(`There is no question ${c.n}.`, true);
        if (n === sref.current.current) return readQuestion();
        return go(n - sref.current.current);
      }
      case 'undo': return undo();
      case 'redo': return redo();
      case 'math-mode': return setMode('math');
      case 'text-mode': return setMode('text');
      case 'time': return void announce(spokenTime(timeLeft(sref.current, Date.now())), true);
      case 'help': return help();
      case 'play-audio': return void playAudio();
      case 'finish': return askFinish();
      case 'stop': return speaker.stop();
      case 'yes':
      case 'no':
        return void announce('There is no question to answer now.', true);
    }
  };

  /** Start a take. "answer" goes into the answer. "command" is a voice command. */
  const startTake = async (kind: 'answer' | 'command') => {
    if (recorder.recording) return;
    speaker.stop();
    audioEl.current?.pause();
    try {
      await recorder.start();
      takeKind.current = kind;
      if (kind === 'command') earcons.command();
      else earcons.start();
      setRecording(kind);
    } catch {
      earcons.error();
      void announce('The microphone did not start. Check microphone access.', true);
    }
  };

  const stopCommand = async (cancel = false) => {
    if (!recorder.recording || takeKind.current !== 'command') return;
    takeKind.current = null;
    setRecording(null);
    setLevel(0);
    const rec = await recorder.stop();
    if (cancel) return;
    earcons.stop();
    setBusy((b) => b + 1);
    try {
      const r = await takeToText(rec);
      if (!r) return void announce('I heard no command.', true);
      const cmd = matchCommand(r.text);
      update((x) => ({
        ...x,
        log: [...x.log, { t: Date.now(), action: 'voice-command', q: x.exam.questions[x.current].id, detail: `${cmd ? cmd.command : 'unknown'}: ${r.text}` }],
      }));
      if (!cmd) return void announce(`I did not understand the command: ${r.text}. Hold control and say "help" for the list.`, true);
      runCommand(cmd);
    } catch {
      earcons.error();
      void announce('Speech-to-text failed. Try the command again.', true);
    } finally {
      setBusy((b) => b - 1);
    }
  };

  const stopTake = async () => {
    if (!recorder.recording) return;
    if (takeKind.current === 'command') return stopCommand();
    takeKind.current = null;
    setRecording(null);
    setLevel(0);
    const rec = await recorder.stop();
    earcons.stop();
    const s = sref.current;
    const qid = s.exam.questions[s.current].id;
    const mode = s.mode;
    if (rec.speechSeconds < 0.25 || rec.pcm16k.length < 16000 * 0.3) {
      void announce('I heard no speech. Nothing was written.', true);
      return;
    }
    const stt = getStt();
    const part: Part = {
      id: uid(),
      at: Date.now(),
      mode,
      status: 'writing',
      raw: '',
      pieces: [],
      plain: '',
      latex: '',
      warnings: [],
      audioKey: `${s.exam.id}/${qid}/${Date.now()}`,
      seconds: Math.round(rec.seconds * 10) / 10,
      sttMs: 0,
      model: stt.model ?? '',
    };
    lastPart.current = part;
    void putAudio(part.audioKey, rec.wav);
    const patch = (p: Partial<Part>) =>
      update((x) => ({ ...x, answers: { ...x.answers, [qid]: (x.answers[qid] ?? []).map((y) => (y.id === part.id ? { ...y, ...p } : y)) } }));
    update((x) => ({ ...x, answers: { ...x.answers, [qid]: [...(x.answers[qid] ?? []), part] } }));
    setBusy((b) => b + 1);
    try {
      // Space takes are always answers. They are never read as commands.
      const r = await takeToText(rec);
      if (!r) {
        update((x) => ({ ...x, answers: { ...x.answers, [qid]: (x.answers[qid] ?? []).filter((y) => y.id !== part.id) } }));
        void announce('I could not hear any words. Nothing was written. Try again.', true);
        return;
      }
      const f = formatTranscript(r.text, mode);
      const done: Partial<Part> = { status: 'done', raw: r.text, pieces: f.pieces, plain: f.plain, latex: f.latex, warnings: f.warnings, sttMs: r.ms };
      patch(done);
      lastPart.current = { ...part, ...done };
      update((x) => ({ ...x, log: [...x.log, { t: Date.now(), action: 'write', q: qid, detail: r.text }] }));
      if (settings.readBackEach && !recorder.recording) void announce(`Written. ${speakPieces(f.pieces)}`, true);
      else earcons.saved();
    } catch (e) {
      patch({ status: 'error', warnings: [String((e as Error).message)] });
      earcons.error();
      void announce('Speech-to-text failed for this part. Your audio is saved. Try again.', true);
    } finally {
      setBusy((b) => b - 1);
    }
  };

  const finish = () => {
    if (!confirmFinish) return askFinish();
    onFinish();
  };

  // Keyboard control.
  // Space: hold to speak an answer. Control: hold to speak a command.
  useEffect(() => {
    const isField = (t: EventTarget | null) =>
      t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));
    const onDown = (e: KeyboardEvent) => {
      if (isField(e.target)) return;
      if (e.key === 'Control') {
        if (e.repeat || e.altKey || e.metaKey || e.shiftKey) return;
        if (recorder.recording) return;
        void startTake('command');
        return;
      }
      // Control plus another key is a browser shortcut (for example Ctrl+R). Cancel the command take.
      if (e.ctrlKey || e.metaKey || e.altKey) {
        if (takeKind.current === 'command') void stopCommand(true);
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        if (e.repeat) return;
        if (recorder.recording) {
          holding.current = false;
          void stopTake();
        } else {
          downAt.current = Date.now();
          holding.current = true;
          void startTake('answer');
        }
        return;
      }
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      if (confirmFinish && k !== 'e') {
        setConfirmFinish(false);
        void announce('The exam continues.', true);
        return;
      }
      const map: Record<string, () => void> = {
        r: readAnswer,
        l: readLast,
        q: readQuestion,
        n: () => go(1),
        p: () => go(-1),
        u: undo,
        y: redo,
        m: () => setMode(sref.current.mode === 'math' ? 'text' : 'math'),
        a: () => void playAudio(),
        t: () => void announce(spokenTime(timeLeft(sref.current, Date.now())), true),
        h: help,
        '?': help,
        e: finish,
        escape: () => speaker.stop(),
      };
      const fn = map[k];
      if (fn) {
        e.preventDefault();
        if (recorder.recording && k !== 'escape') void stopTake().then(fn);
        else fn();
      }
    };
    const onUp = (e: KeyboardEvent) => {
      if (isField(e.target)) return;
      if (e.key === 'Control') {
        if (takeKind.current === 'command') void stopCommand();
        return;
      }
      if (e.code !== 'Space') return;
      e.preventDefault();
      if (holding.current && takeKind.current === 'answer' && Date.now() - downAt.current > HOLD_MS) void stopTake();
      holding.current = false;
    };
    // If the window loses focus while a key is held, stop the take so it does not run forever.
    const onBlur = () => {
      if (takeKind.current === 'command') void stopCommand(true);
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
    };
  });

  const left = timeLeft(session, now);

  return (
    <div
      className="exam"
      ref={rootRef}
      tabIndex={-1}
      role="application"
      aria-roledescription="voice exam"
      aria-label="Exam. Hold space to speak an answer. Hold control to speak a command. Press H for help."
    >
      <header className="bar">
        <div>
          <strong>{session.exam.title}</strong>
          <span className="who">
            {session.student.name || 'Candidate'} {session.student.candidate && `· ${session.student.candidate}`}
          </span>
        </div>
        <div className={`clock ${left < 5 * 60000 ? 'low' : ''}`} aria-label={spokenTime(left)}>
          {fmtClock(left)}
        </div>
      </header>

      <nav className="qnav" aria-label="Questions">
        {session.exam.questions.map((qq, i) => {
          const n = (session.answers[qq.id] ?? []).filter((p) => p.status === 'done').length;
          return (
            <button
              key={qq.id}
              aria-current={i === session.current ? 'step' : undefined}
              className={i === session.current ? 'cur' : n ? 'has' : ''}
              onClick={() => go(i - session.current)}
              aria-label={`Question ${i + 1}, ${n ? `${n} parts` : 'no answer'}`}
            >
              {i + 1}
            </button>
          );
        })}
      </nav>

      <section className="question" aria-labelledby="qh">
        <h2 id="qh">
          Question {session.current + 1} of {session.exam.questions.length}
          {q.marks !== undefined && <span className="marks"> · {q.marks} marks</span>}
        </h2>
        <p className="qtext" dangerouslySetInnerHTML={{ __html: renderQuestionHtml(q.text) }} />
      </section>

      <section className="controls" aria-label="Dictation">
        <button
          className={`mic ${recording === 'answer' ? 'on' : ''}`}
          onPointerDown={() => void (recording ? stopTake() : startTake('answer'))}
          aria-pressed={recording === 'answer'}
          aria-label={recording === 'answer' ? 'Stop answer recording' : 'Start answer recording'}
        >
          <span className="dot" style={{ transform: `scale(${recording === 'answer' ? 1 + level * 0.6 : 1})` }} />
          {recording === 'answer' ? 'Listening to your answer…' : 'Hold Space: answer'}
        </button>
        <button
          className={`mic cmd ${recording === 'command' ? 'on' : ''}`}
          onPointerDown={() => void (recording ? stopTake() : startTake('command'))}
          aria-pressed={recording === 'command'}
          aria-label={recording === 'command' ? 'Stop command recording' : 'Start command recording'}
        >
          <span className="dot" style={{ transform: `scale(${recording === 'command' ? 1 + level * 0.6 : 1})` }} />
          {recording === 'command' ? 'Listening for a command…' : 'Hold Ctrl: command'}
        </button>
        <div className="modes" role="radiogroup" aria-label="Input mode">
          <button role="radio" aria-checked={session.mode === 'text'} onClick={() => setMode('text')}>
            Text
          </button>
          <button role="radio" aria-checked={session.mode === 'math'} onClick={() => setMode('math')}>
            Maths
          </button>
        </div>
        <div className="status" aria-hidden="true">
          {busy > 0 ? 'Working…' : recording === 'command' ? 'Command' : recording ? 'Recording' : 'Ready'}
        </div>
      </section>

      <section className="answer" aria-labelledby="ah">
        <h3 id="ah">Your answer</h3>
        {parts.length === 0 && <p className="empty">No answer yet. Hold space and speak.</p>}
        <ol className="parts">
          {parts.map((p, i) => (
            <li key={p.id} className={p.status}>
              <div className="written">
                {p.status === 'writing' && <em>Writing…</em>}
                {p.status === 'error' && <em>Speech-to-text failed. The audio is saved.</em>}
                {p.status === 'done' &&
                  p.pieces.map((pc, j) =>
                    pc.kind === 'text' ? (
                      <span key={j}>{pc.text} </span>
                    ) : (
                      <span key={j} className="m" dangerouslySetInnerHTML={{ __html: renderMath(pc.latex, pc.display) + ' ' }} />
                    ),
                  )}
              </div>
              {p.status === 'done' && (
                <details>
                  <summary>Part {i + 1} details</summary>
                  <dl>
                    <dt>Exact words heard</dt>
                    <dd>{p.raw}</dd>
                    <dt>LaTeX</dt>
                    <dd>
                      <code>{p.latex}</code>
                    </dd>
                    <dt>Mode, time</dt>
                    <dd>
                      {p.mode}, {p.seconds}s audio, {p.sttMs} ms to write
                    </dd>
                    {p.warnings.length > 0 && (
                      <>
                        <dt>Notes</dt>
                        <dd>{p.warnings.join('; ')}</dd>
                      </>
                    )}
                  </dl>
                </details>
              )}
              <div className="pactions">
                <button onClick={() => void playAudio(p)}>Play audio</button>
                {p.status === 'done' && <button onClick={() => void announce(speakPieces(p.pieces), true)}>Read</button>}
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="toolbar" aria-label="Actions">
        <button onClick={readQuestion}>Q · Read question</button>
        <button onClick={readAnswer}>R · Read answer</button>
        <button onClick={undo}>U · Remove last part</button>
        <button onClick={redo}>Y · Put back</button>
        <button onClick={() => go(-1)}>P · Previous</button>
        <button onClick={() => go(1)}>N · Next</button>
        <button onClick={help}>H · Help</button>
        <button className="danger" onClick={finish}>
          {confirmFinish ? 'E · Confirm end exam' : 'E · End exam'}
        </button>
      </section>
    </div>
  );
}
