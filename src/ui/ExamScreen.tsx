// Hands-free exam. The app reads the question, then listens.
// Each thing the student says is either a command ("next question") or part of the answer.
// A take is a command only when the whole take is a command phrase. Everything else is written, word for word.
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { escapeLatexText, formatTranscript } from '../lib/math';
import { speakPieces, speakQuestion } from './speech';
import { matchCommand, spokenQuestionNumber, type CommandMatch } from '../lib/commands';
import { matchChoice, matchTrueFalse, optionLetter } from '../lib/options';
import { endWithMark, onlySpokenMark } from '../lib/punctuation';
import { ui } from '../lib/ui-text';
import { t, type MsgKey } from '../lib/i18n';
import { questionKind } from '../exam/types';
import { promptEcho, transcribe, turns, type Heard } from '../voice/converse';
import { earcons, live, recorder, speaker, type Settings } from '../voice/instance';
import { decodeWav, recordingFrom, TARGET_RATE } from '../voice/recorder';
import { getAudio, isComeback, putAudio, type Part, type Session } from '../store/session';
import { renderMath, renderQuestionHtml } from '../store/export';
import { useTurnKeys } from './useTurnKeys';
import { enterExamLock, exitExamLock, fullscreenWorks, isFullscreen } from './fullscreen';
import { Chat, StatusLight, type Line, type TurnState } from './Chat';

interface Props {
  session: Session;
  settings: Settings;
  update: (fn: (s: Session) => Session) => void;
  onFinish: () => void;
  announce: (msg: string, speak?: boolean) => Promise<void>;
}

/**
 * The command in a take. Checks the text, then the decode with no prompt (alt): a short command
 * like "remove that" can come back as "x" when Whisper copies from the prompt. Same rules in every mode.
 */
function heardCommand(h: Heard, opts?: { strict?: boolean }): { m: CommandMatch; text: string } | null {
  for (const text of [h.text, h.alt]) {
    const m = text ? matchCommand(text, opts) : null;
    if (m) return { m, text: text as string };
  }
  return null;
}

/** At the start, wait this long for full screen before pausing. */
const START_GRACE_MS = 1500;

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));
const timeLeft = (s: Session, now: number) => s.startedAt + s.exam.durationMinutes * 60000 - now;

function fmtClock(ms: number) {
  const neg = ms < 0;
  const sec = Math.abs(Math.round(ms / 1000));
  return `${neg ? '-' : ''}${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

export function ExamScreen({ session, update, onFinish }: Props) {
  const [now, setNow] = useState(Date.now());
  const [state, setState] = useState<TurnState>('idle');
  const [level, setLevel] = useState(0);
  const [lines, setLines] = useState<Line[]>([]);
  const sref = useRef(session);
  sref.current = session;
  const pending = useRef<(() => Promise<void>) | null>(null);
  const warned = useRef(new Set<number>());
  const audioEl = useRef<HTMLAudioElement | null>(null);
  const done = useRef(false);
  // A reload or a crash brings the student back here. Say so, and say that nothing is lost.
  // Read once from the first render, so a second effect run (React strict mode) does not change it.
  const [back] = useState(() => isComeback(session));

  const L = () => live.settings.lang;
  const T = (k: MsgKey, v?: Record<string, string | number>) => t(L(), k, v);
  const log = (l: Line) => setLines((x) => [...x.slice(-30), l]);
  /** What the app said last, for "read it again". */
  const lastSaid = useRef('');
  /**
   * Paused: the app is out of full screen, or the page is hidden. Nothing speaks or listens until it comes back.
   * cutOff: what the pause stopped the app from saying. It is said again after the pause.
   */
  const paused = useRef(false);
  const cutOff = useRef('');
  const speaking = useRef('');
  const say = async (text: string) => {
    if (paused.current) {
      cutOff.current = text;
      return;
    }
    log({ who: 'app', text });
    lastSaid.current = text;
    speaking.current = text;
    try {
      await turns.say(text);
    } finally {
      speaking.current = '';
    }
  };
  /** Listen for the student. While paused, hear nothing (no microphone). */
  const hear = (o: Parameters<typeof turns.hear>[0]) => (paused.current ? Promise.resolve(null) : turns.hear(o));
  /** Change the session now (the loop reads sref at once) and save it. */
  const mutate = (fn: (s: Session) => Session) => {
    const n = fn(sref.current);
    sref.current = n;
    update(() => n);
  };
  const addLog = (action: string, detail?: string) =>
    mutate((x) => ({ ...x, log: [...x.log, { t: Date.now(), action, q: x.exam.questions[x.current].id, detail }] }));

  /** Run fn at the next safe point: stop listening, run it, then listen again. */
  const interrupt = (fn: () => Promise<void>) => {
    pending.current = fn;
    speaker.stop();
    turns.cancel();
  };

  const cur = () => sref.current.exam.questions[sref.current.current];
  const doneParts = () => (sref.current.answers[cur().id] ?? []).filter((p) => p.status === 'done');

  /**
   * withAnswer: the student came back to a question that has an answer. Read the answer
   * after the question, then say how to go on, so they do not say it all again.
   */
  const questionText = (withAnswer = false) => {
    const s = sref.current;
    const q = cur();
    const kind = questionKind(q);
    const d = withAnswer ? doneParts() : [];
    // Each new line is a new point. The voice leaves a longer pause there than after a sentence.
    let out = `${T('questionIntro', { n: s.current + 1, total: s.exam.questions.length })} `;
    if (q.marks !== undefined) out += `${q.marks === 1 ? T('oneMark') : T('marks', { marks: q.marks })}`;
    out += `\n${speakQuestion(q.text, q.spoken)}`;
    if (kind === 'mcq' && q.options) {
      out += `\n${T('optionsAre')} ` + q.options.map((o, i) => `${optionLetter(i)}. ${q.spokenOptions?.[i] ?? speakQuestion(o)}.`).join(' ');
      if (!d.length) out += `\n${T('mcqPrompt')}`;
    } else if (kind === 'truefalse') {
      if (!d.length) out += `\n${T('tfPrompt')}`;
    } else if (!d.length) out += `\n${T('speakAnswer')} ${T('keyboardOn')}`;
    if (d.length) {
      out += `\n${T('answeredAlready')}\n${d.map((p) => speakPieces(p.pieces)).join('\n')}`;
      out += `\n${T(kind === 'mcq' || kind === 'truefalse' ? 'changeChoice' : 'continueAnswer')}`;
      if (kind !== 'mcq' && kind !== 'truefalse') out += ` ${T('keyboardOn')}`;
    }
    return out;
  };
  const readQuestion = (withAnswer = false) => say(questionText(withAnswer));

  const readAnswer = async () => {
    const d = doneParts();
    if (!d.length) return say(T('noAnswerYet'));
    await say(`${T('yourAnswer')}\n${d.map((p) => speakPieces(p.pieces)).join('\n')}`);
  };

  const go = async (to: number): Promise<void> => {
    const s = sref.current;
    if (to < 0) return say(T('firstQuestion'));
    // "Next" on the last question: walk through the questions with no answer, then ask to finish.
    if (to >= s.exam.questions.length) return askFinish(true);
    mutate((x) => ({ ...x, current: to, log: [...x.log, { t: Date.now(), action: 'go', q: x.exam.questions[to].id }] }));
    await readQuestion(true);
  };

  /** The last undo or clear that removed more than one part. "put back" restores all of them. */
  const lastBulk = useRef<{ q: string; n: number } | null>(null);

  /** Remove the last n written parts of this answer. */
  const removeLast = (n: number) => {
    const qid = cur().id;
    const list = sref.current.answers[qid] ?? [];
    const idxs: number[] = [];
    for (let i = list.length - 1; i >= 0 && idxs.length < n; i--) if (list[i].status === 'done') idxs.push(i);
    if (!idxs.length) return [];
    const gone = idxs.map((i) => list[i]).reverse();
    mutate((x) => ({
      ...x,
      answers: { ...x.answers, [qid]: list.filter((_, i) => !idxs.includes(i)) },
      removed: { ...x.removed, [qid]: [...(x.removed[qid] ?? []), ...gone] },
      log: [...x.log, ...gone.map((p) => ({ t: Date.now(), action: 'remove-part', q: qid, detail: p.raw }))],
    }));
    lastBulk.current = gone.length > 1 ? { q: qid, n: gone.length } : null;
    return gone;
  };

  /** Tell the student where the answer now ends, so they know where to go on from. */
  const nowEnds = () => {
    const last = doneParts().at(-1);
    return last ? T('nowEnds', { text: speakPieces(last.pieces) }) : T('noAnswerYet');
  };

  const undo = async (count = 1) => {
    const gone = removeLast(count);
    if (!gone.length) return say(T('nothingToRemove'));
    const what = gone.length === 1 ? T('removed', { text: speakPieces(gone[0].pieces) }) : T('removedMany', { n: gone.length });
    await say(`${what} ${nowEnds()}`);
  };

  const redo = async () => {
    const qid = cur().id;
    const rem = sref.current.removed[qid] ?? [];
    if (!rem.length) return say(T('nothingToRemove'));
    const n = lastBulk.current?.q === qid ? Math.min(lastBulk.current.n, rem.length) : 1;
    lastBulk.current = null;
    const back = rem.slice(-n);
    mutate((x) => ({
      ...x,
      answers: { ...x.answers, [qid]: [...(x.answers[qid] ?? []), ...back] },
      removed: { ...x.removed, [qid]: rem.slice(0, -n) },
      log: [...x.log, ...back.map((p) => ({ t: Date.now(), action: 'restore-part', q: qid, detail: p.raw }))],
    }));
    await say(n > 1 ? T('putBackMany', { n }) : T('putBack'));
  };

  /** Delete the full answer to this question, after a yes. */
  const askClear = async () => {
    if (!doneParts().length) return say(T('nothingToRemove'));
    for (let i = 0; i < 2; i++) {
      await say(T('confirmClear'));
      const h = await hear({ silenceMs: 1200 });
      if (!h?.text) continue;
      log({ who: 'you', text: h.text });
      const c = heardCommand(h)?.m.command;
      if (c === 'yes' || c === 'clear') {
        removeLast(Infinity);
        return say(T('cleared'));
      }
      if (c === 'no') break;
    }
    await say(T('keptAnswer'));
  };

  const timeMsg = () => {
    const left = timeLeft(sref.current, Date.now());
    return left <= 0 ? T('timeUp') : T('timeLeft', { min: Math.max(1, Math.round(left / 60000)) });
  };

  const finishNow = async () => {
    if (done.current) return;
    done.current = true;
    turns.cancel();
    await say(T('finished'));
    exitExamLock();
    onFinish();
  };

  /**
   * Before finishing, ask once: say how many questions have answers and which have none,
   * then "Do you want to finish the exam?" Yes finishes. "Go to question 2" goes there.
   * No asks which question to go to. Silence keeps the exam going: it never finishes by silence.
   */
  const askFinish = async (fromLast = false): Promise<void> => {
    const s = sref.current;
    const total = s.exam.questions.length;
    const missing = s.exam.questions.flatMap((q, i) => ((s.answers[q.id] ?? []).some((p) => p.status === 'done') ? [] : [i + 1]));
    const answered = total - missing.length;
    const intro = fromLast ? `${T('lastDone')} ` : '';
    let summary = T('allAnswered', { total });
    if (missing.length) {
      const nums = missing.length === 1 ? `${missing[0]}` : `${missing.slice(0, -1).join(', ')} ${T('andWord')} ${missing.at(-1)}`;
      const list = `${T(missing.length === 1 ? 'questionWord' : 'questionsWord')} ${nums}`;
      summary = T('unansweredList', { answered, total, list });
      addLog('unanswered', missing.join(','));
    }
    for (let i = 0; i < 2; i++) {
      // A click (another question, a button) asked for something else. Stop asking.
      if (pending.current) return;
      // The first time, give the summary too. A second try only asks again.
      await say(i === 0 ? `${intro}${summary} ${T('finishAsk')}` : T('finishAsk'));
      const h = await hear({ silenceMs: 1200 });
      if (pending.current) return;
      if (!h?.text) continue;
      log({ who: 'you', text: h.text });
      const m = heardCommand(h)?.m;
      const c = m?.command;
      if (c === 'yes' || c === 'finish') return finishNow();
      if (c === 'goto' && m) return runCommand(m);
      if (c === 'no') return askWhichQuestion();
    }
    await say(T('continueExam'));
  };

  /** After "no" to finishing: ask which question to go to, and go there. Silence keeps the exam where it is. */
  const askWhichQuestion = async (): Promise<void> => {
    const total = sref.current.exam.questions.length;
    for (let i = 0; i < 2; i++) {
      if (pending.current) return;
      await say(T('whichQuestion'));
      const h = await hear({ silenceMs: 1200 });
      if (pending.current) return;
      if (!h?.text) continue;
      log({ who: 'you', text: h.text });
      const n = spokenQuestionNumber(h.text);
      if (n !== undefined && n >= 1 && n <= total) return go(n - 1);
      if (n !== undefined) await say(T('noSuchQuestion', { n }));
      // "No" again: the student wants to stay here.
      else if (matchCommand(h.text)?.command === 'no') break;
    }
    await say(T('continueExam'));
  };

  const playAudio = async () => {
    const last = doneParts().at(-1);
    if (!last) return say(T('noAnswerYet'));
    // A typed part has no recording.
    if (!last.audioKey) return say(`${T('wrote')} ${speakPieces(last.pieces)}`);
    const blob = await getAudio(last.audioKey);
    if (!blob) return;
    speaker.stop();
    audioEl.current?.pause();
    const a = new Audio(URL.createObjectURL(blob));
    audioEl.current = a;
    await new Promise<void>((r) => {
      a.onended = () => {
        URL.revokeObjectURL(a.src);
        r();
      };
      void a.play().catch(() => r());
    });
  };

  const setMode = async (mode: Session['mode']) => {
    mutate((x) => ({ ...x, mode, log: [...x.log, { t: Date.now(), action: 'mode', detail: mode }] }));
    await say(T(mode === 'math' ? 'mathMode' : 'textMode'));
  };

  const runCommand = async (c: CommandMatch): Promise<void> => {
    switch (c.command) {
      case 'read-question': return readQuestion();
      case 'read-answer': return readAnswer();
      case 'repeat': return lastSaid.current ? say(lastSaid.current) : readQuestion();
      case 'read-last': {
        const last = doneParts().at(-1);
        return say(last ? speakPieces(last.pieces) : T('noAnswerYet'));
      }
      case 'next': return go(sref.current.current + 1);
      case 'previous': return go(sref.current.current - 1);
      case 'goto': {
        const n = (c.n ?? 0) - 1;
        if (n < 0 || n >= sref.current.exam.questions.length) return say(T('noSuchQuestion', { n: c.n ?? 0 }));
        return go(n);
      }
      case 'undo': return undo(c.count ?? 1);
      case 'clear': return askClear();
      case 'redo': return redo();
      case 'math-mode': return setMode('math');
      case 'text-mode': return setMode('text');
      case 'time': return say(timeMsg());
      case 'help': return say(live.settings.ctrlCommands ? `${T('ctrlCommands')} ${T('help')}` : T('help'));
      case 'play-audio': return playAudio();
      case 'finish': return askFinish();
      case 'start':
      case 'yes':
      case 'no':
        return;
    }
  };

  /** Save the take as a new answer part. Returns the part. */
  const savePart = (h: Heard, write: { raw: string; pieces: Part['pieces']; plain: string; latex: string; warnings: string[] }, replace = false) => {
    const s = sref.current;
    const qid = cur().id;
    const part: Part = {
      id: uid(),
      at: Date.now(),
      mode: s.mode,
      status: 'done',
      ...write,
      // Tell the reviewer when speech-to-text could not decode part of the take. The audio is kept.
      warnings: h.unclear ? [...write.warnings, 'Part of this take was unclear. Some words may be missing. Listen to the audio.'] : write.warnings,
      audioKey: `${s.exam.id}/${qid}/${Date.now()}`,
      seconds: Math.round(h.rec.seconds * 10) / 10,
      sttMs: h.ms,
      model: h.engine,
    };
    // The audio of this take is already saved (see onTake). Use it, do not save it twice.
    if (s.pending?.q === qid) part.audioKey = s.pending.audioKey;
    else void putAudio(part.audioKey, h.rec.wav);
    mutate((x) => {
      const old = x.answers[qid] ?? [];
      return {
        ...x,
        pending: undefined,
        answers: { ...x.answers, [qid]: replace ? [part] : [...old, part] },
        removed: replace && old.length ? { ...x.removed, [qid]: [...(x.removed[qid] ?? []), ...old] } : x.removed,
        log: [...x.log, { t: Date.now(), action: 'write', q: qid, detail: h.text }],
      };
    });
    return part;
  };

  /**
   * After a choice, ask before moving on. Yes goes to the next question. No asks for the answer again.
   * Anything else (another option, a command) is handled as a normal take.
   */
  const confirmNext = async (): Promise<void> => {
    for (let i = 0; i < 2; i++) {
      if (pending.current) return;
      await say(T('confirmNext'));
      const h = await hear({ silenceMs: 1500 });
      if (pending.current) return;
      if (!h?.text) continue;
      log({ who: 'you', text: h.text });
      const c = heardCommand(h)?.m.command;
      if (c === 'yes' || c === 'next') {
        addLog('confirm-next', h.text);
        return go(sref.current.current + 1);
      }
      if (c === 'no') return say(T('sayAgain'));
      return handle(h);
    }
    if (!pending.current) await say(T('stayHere'));
  };

  /**
   * The take was only spoken punctuation ("full stop"). Put the mark at the end of the last part.
   * "new paragraph" alone needs nothing: the next take is a new paragraph.
   */
  const addMark = (h: Heard, mark: string) => {
    const qid = cur().id;
    const i = (sref.current.answers[qid] ?? []).map((p) => p.status).lastIndexOf('done');
    if (mark === '\n' || i < 0) return earcons.saved();
    mutate((x) => {
      const list = [...(x.answers[qid] ?? [])];
      const p = list[i];
      const pieces = [...p.pieces];
      const last = pieces[pieces.length - 1];
      if (last?.kind === 'text') pieces[pieces.length - 1] = { ...last, text: endWithMark(last.text, mark) };
      else pieces.push({ kind: 'text', text: mark });
      const end = (s: string) => (last?.kind === 'text' ? endWithMark(s, mark) : s + mark);
      list[i] = { ...p, pieces, plain: end(p.plain), latex: end(p.latex) };
      return { ...x, answers: { ...x.answers, [qid]: list }, log: [...x.log, { t: Date.now(), action: 'punctuate', q: qid, detail: h.text }] };
    });
    earcons.saved();
  };

  const handle = async (h: Heard) => {
    if (h.forced && !h.text) return say(T('noSpeech'));
    const forcedCmd = h.forced === 'command';
    const heard = h.forced === 'answer' ? null : heardCommand(h, { strict: !forcedCmd });
    const cmd = heard?.m ?? null;
    // The student is typing. The microphone may hear the keys: only commands count until they press Enter.
    if (draftRef.current.trim() && !cmd && h.forced !== 'answer') return;
    // A take that is only "full stop" or "comma" goes on the end of the answer, before commands ("stop").
    const kindNow = questionKind(cur());
    const mark = forcedCmd || sref.current.mode === 'math' || kindNow === 'mcq' || kindNow === 'truefalse' ? null : onlySpokenMark(h.text);
    if (mark) return addMark(h, mark);
    if (cmd && !(cmd.command === 'yes' || cmd.command === 'no' || cmd.command === 'start')) {
      addLog('voice-command', `${cmd.command}: ${heard?.text ?? h.text}`);
      return runCommand(cmd);
    }
    if (forcedCmd) return say(`${T('notUnderstood')} ${h.text}`);
    const q = cur();
    const kind = questionKind(q);
    if (kind === 'mcq' && q.options) {
      // The letter or number ("option C", "option three") or the option itself ("Mars").
      const c = matchChoice(h.text, q.options, q.spokenOptions) ?? (h.alt ? matchChoice(h.alt, q.options, q.spokenOptions) : null);
      if (!c) return say(`${T('notUnderstood')} ${T('mcqPrompt')}`);
      if ('ambiguous' in c) return say(T('mcqPrompt'));
      return choose(c.index, h);
    }
    if (kind === 'truefalse') {
      const v = matchTrueFalse(h.text);
      if (v === null) return say(`${T('notUnderstood')} ${T('tfPrompt')}`);
      return chooseTF(v, h);
    }
    // "x", "1", "1 x" copied from the prompt, not heard. Never write it: ask again.
    if (promptEcho(h.text, h.alt)) {
      addLog('not-written', `${h.text} (heard without prompt: ${h.alt || 'nothing'})`);
      return say(T('notUnderstood'));
    }
    const f = formatTranscript(h.text, sref.current.mode);
    // "end math" at the end of a maths-mode take closes maths. The next take is text again.
    if (f.closed && sref.current.mode === 'math') mutate((x) => ({ ...x, mode: 'text', log: [...x.log, { t: Date.now(), action: 'mode', detail: 'text' }] }));
    // Only marker words or punctuation: nothing to write.
    if (!f.plain.replace(/[\s.,;:!?।]/g, '')) return earcons.saved();
    savePart(h, { raw: h.text, pieces: f.pieces, plain: f.plain, latex: f.latex, warnings: f.warnings });
    if (live.settings.readBackEach) await say(`${T('wrote')} ${speakPieces(f.pieces)}`);
    else earcons.saved();
  };

  /** Save a choice. From speech (h), or a click when there is no take (fallback for a helper). */
  const saveChoice = (label: string, h?: Heard) => {
    if (h) return void savePart(h, { raw: h.text, pieces: [{ kind: 'text', text: label }], plain: label, latex: label, warnings: [] }, true);
    const qid = cur().id;
    const part: Part = { id: uid(), at: Date.now(), mode: 'text', status: 'done', raw: label, pieces: [{ kind: 'text', text: label }], plain: label, latex: label, warnings: [], audioKey: '', seconds: 0, sttMs: 0, model: 'click' };
    mutate((x) => {
      const old = x.answers[qid] ?? [];
      return {
        ...x,
        answers: { ...x.answers, [qid]: [part] },
        removed: old.length ? { ...x.removed, [qid]: [...(x.removed[qid] ?? []), ...old] } : x.removed,
        log: [...x.log, { t: Date.now(), action: 'write', q: qid, detail: `clicked: ${label}` }],
      };
    });
  };
  const choose = async (i: number, h?: Heard) => {
    const q = cur();
    if (!q.options?.[i]) return;
    saveChoice(`(${optionLetter(i)}) ${q.options[i]}`, h);
    await say(T('chose', { letter: optionLetter(i), option: q.spokenOptions?.[i] ?? speakQuestion(q.options[i]) }));
    return confirmNext();
  };
  const chooseTF = async (v: boolean, h?: Heard) => {
    saveChoice(v ? 'True' : 'False', h);
    await say(T('choseTF', { value: T(v ? 'trueWord' : 'falseWord') }));
    return confirmNext();
  };

  /** A typed answer (Enter in the answer box). Save it as a part, then read it back. */
  const addTyped = async (text: string) => {
    const qid = cur().id;
    const part: Part = {
      id: uid(),
      at: Date.now(),
      mode: 'text',
      status: 'done',
      raw: text,
      pieces: [{ kind: 'text', text }],
      plain: text,
      latex: escapeLatexText(text),
      warnings: [],
      audioKey: '',
      seconds: 0,
      sttMs: 0,
      model: 'keyboard',
    };
    mutate((x) => ({
      ...x,
      answers: { ...x.answers, [qid]: [...(x.answers[qid] ?? []), part] },
      log: [...x.log, { t: Date.now(), action: 'write', q: qid, detail: `typed: ${text}` }],
    }));
    log({ who: 'you', text });
    earcons.saved();
    await say(`${T('wrote')} ${text}`);
  };
  const [draft, setDraft] = useState('');
  const draftRef = useRef('');
  const onTypeKey = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setDraft('');
    draftRef.current = '';
    interrupt(() => addTyped(text));
  };

  /** Forget the take in progress (it was written, or it was a command or noise). */
  const clearPending = () => {
    if (sref.current.pending) mutate((x) => ({ ...x, pending: undefined }));
  };

  /**
   * The page closed while a take was being written. Its audio is saved. Write it now,
   * so the student does not lose what they said. If that fails, keep the audio for the helper.
   */
  const recoverPending = async () => {
    const p = sref.current.pending;
    if (!p) return;
    const blob = await getAudio(p.audioKey);
    if (!blob) return clearPending();
    await say(T('recovering'));
    try {
      const { pcm, rate } = decodeWav(await blob.arrayBuffer());
      if (rate !== TARGET_RATE) throw new Error(`Unexpected sample rate ${rate}`);
      const rec = recordingFrom(pcm);
      const r = await transcribe(rec, { prompt: speakQuestion(cur().text, cur().spoken) });
      addLog('recover', r?.text ?? '');
      if (r && p.q === cur().id) await handle({ ...r, rec });
      else if (r) savePart({ ...r, rec }, { raw: r.text, pieces: [{ kind: 'text', text: r.text }], plain: r.text, latex: r.text, warnings: [] });
    } catch (e) {
      console.error(e);
      // Keep the recording as a part the helper can find and play.
      const bad: Part = {
        id: uid(),
        at: p.at,
        mode: sref.current.mode,
        status: 'error',
        raw: '',
        pieces: [],
        plain: '',
        latex: '',
        warnings: ['Not written: the page closed while writing. The audio is saved.'],
        audioKey: p.audioKey,
        seconds: p.seconds,
        sttMs: 0,
        model: '',
      };
      mutate((x) => ({ ...x, answers: { ...x.answers, [p.q]: [...(x.answers[p.q] ?? []), bad] }, log: [...x.log, { t: Date.now(), action: 'recover-failed', q: p.q }] }));
      await say(T('sttFailed'));
    } finally {
      clearPending();
    }
  };

  // Pause and resume. Leaving full screen or hiding the page stops all sound and listening at once.
  const [isPaused, setPaused] = useState(false);
  const resumeWaiters = useRef<(() => void)[]>([]);
  const pause = (why: string) => {
    if (done.current || paused.current) return;
    paused.current = true;
    setPaused(true);
    // Say again after the pause what was cut off: the question, or a message.
    if (speaking.current) cutOff.current = speaking.current;
    speaker.stop();
    audioEl.current?.pause();
    turns.cancel();
    addLog('pause', why);
  };
  const resume = (why: string) => {
    if (!paused.current) return;
    paused.current = false;
    setPaused(false);
    addLog('resume', why);
    const ws = resumeWaiters.current;
    resumeWaiters.current = [];
    // Stop the pause message if it is still playing.
    speaker.stop();
    for (const w of ws) w();
    // A short pause can end before the loop starts to wait. Then say again here what was cut off.
    if (!ws.length && cutOff.current) {
      const again = cutOff.current;
      cutOff.current = '';
      interrupt(() => say(again));
    }
  };
  /**
   * Called by the conversation loop while paused. Say once (and every 30 seconds) how to go back, then wait.
   * After the pause, say that the exam continues and say again what was cut off.
   */
  const holdWhilePaused = async () => {
    const back = new Promise<void>((r) => resumeWaiters.current.push(r));
    let resumed = false;
    void back.then(() => (resumed = true));
    while (!resumed && !done.current) {
      log({ who: 'app', text: T('pausedOutside') });
      // Not say(): say() is silent while paused. This is the one message the pause allows.
      await turns.say(T('pausedOutside'));
      await Promise.race([back, new Promise((r) => setTimeout(r, 30000))]);
    }
    if (done.current) return;
    const again = cutOff.current;
    cutOff.current = '';
    await say(T('resumed'));
    if (again) await say(again);
  };

  // The conversation loop.
  useEffect(() => {
    let alive = true;
    addLog('open', back ? 'comeback' : undefined);
    turns.onState = setState;
    recorder.onLevel = setLevel;
    turns.onNotice = (text) => log({ who: 'app', text });
    // Save the audio of each take before it is written. A crash while writing then loses nothing.
    turns.onTake = (rec) => {
      const s = sref.current;
      const qid = cur().id;
      const audioKey = `${s.exam.id}/${qid}/${Date.now()}`;
      void putAudio(audioKey, rec.wav);
      mutate((x) => ({ ...x, pending: { q: qid, audioKey, at: Date.now(), seconds: Math.round(rec.seconds * 10) / 10 } }));
    };
    const promptFor = () => {
      const q = cur();
      const last = doneParts().at(-1)?.raw ?? '';
      return `${speakQuestion(q.text, q.spoken)} ${last}`.slice(-600);
    };
    const timer = setTimeout(async () => {
      if (back) {
        const s = sref.current;
        await say(T('welcomeBack', { n: s.current + 1, total: s.exam.questions.length }));
        try {
          await recoverPending();
        } catch (e) {
          console.error(e);
        }
      } else await say(T('timerStarted'));
      await readQuestion(back);
      while (alive && !done.current) {
        const p = pending.current;
        if (p) {
          pending.current = null;
          await p();
          continue;
        }
        if (paused.current) {
          await holdWhilePaused();
          continue;
        }
        const h = await hear({ prompt: promptFor(), keyterms: [] });
        if (!alive) break;
        if (pending.current || !h) continue;
        log({ who: 'you', text: h.text || '…' });
        try {
          await handle(h);
        } catch (e) {
          console.error(e);
          earcons.error();
          await say(T('sttFailed'));
        } finally {
          clearPending();
        }
      }
    });
    return () => {
      clearTimeout(timer);
      alive = false;
      turns.cancel();
      turns.onState = null;
      turns.onTake = null;
      turns.onNotice = null;
      recorder.onLevel = null;
      speaker.stop();
    };
    // Run once.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Exam lock: full screen while the exam runs. Leaving it covers the exam and goes in the audit log.
  const [outside, setOutside] = useState(() => fullscreenWorks() && !isFullscreen());
  useEffect(() => {
    const note = (action: string) => mutate((x) => ({ ...x, log: [...x.log, { t: Date.now(), action, q: cur().id }] }));
    /** Pause when out of full screen or hidden. Resume when both are back. */
    const check = (why: string) => {
      if (done.current) return;
      const out = (fullscreenWorks() && !isFullscreen()) || document.hidden;
      if (out) pause(why);
      else resume(why);
    };
    const onFs = () => {
      if (done.current) return;
      const full = isFullscreen();
      setOutside(!full);
      note(full ? 'fullscreen-return' : 'fullscreen-exit');
      check(full ? 'fullscreen-return' : 'fullscreen-exit');
    };
    const onVis = () => {
      if (done.current) return;
      note(document.hidden ? 'page-hidden' : 'page-visible');
      check(document.hidden ? 'page-hidden' : 'page-visible');
    };
    const onLeave = (e: BeforeUnloadEvent) => {
      if (!done.current) e.preventDefault();
    };
    // Browsers allow full screen only after a key press or click. Any key or click brings it back,
    // so a blind student does not have to find the button.
    const onGesture = () => {
      if (!done.current && !isFullscreen()) void enterExamLock();
    };
    document.addEventListener('fullscreenchange', onFs);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('beforeunload', onLeave);
    window.addEventListener('keydown', onGesture, true);
    window.addEventListener('pointerdown', onGesture, true);
    // Start asked for full screen a moment ago. It may have switched on before this listener was ready.
    // Give it a moment before pausing, so a normal start does not say "paused".
    setOutside(fullscreenWorks() && !isFullscreen());
    const first = setTimeout(() => {
      if (fullscreenWorks() && !isFullscreen()) setOutside(true);
      check('start');
    }, START_GRACE_MS);
    return () => {
      clearTimeout(first);
      window.removeEventListener('keydown', onGesture, true);
      window.removeEventListener('pointerdown', onGesture, true);
      document.removeEventListener('fullscreenchange', onFs);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('beforeunload', onLeave);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Timer and time warnings.
  useEffect(() => {
    const id = setInterval(() => {
      const n = Date.now();
      setNow(n);
      const left = timeLeft(sref.current, n);
      for (const mark of [5, 0]) {
        if (left <= mark * 60000 && !warned.current.has(mark)) {
          warned.current.add(mark);
          if (mark === 5 && left < 4 * 60000) continue;
          interrupt(async () => {
            if (mark === 0) {
              await say(T('timeUp'));
              await finishNow();
            } else await say(T('fiveMinutes'));
          });
        }
      }
    }, 1000);
    return () => clearInterval(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Optional backup keys for a helper or a student who prefers keys.
  useTurnKeys((e) => {
    const k = e.key.toLowerCase();
    const map: Record<string, () => Promise<void>> = {
      q: readQuestion,
      r: readAnswer,
      n: () => go(sref.current.current + 1),
      p: () => go(sref.current.current - 1),
      u: () => undo(),
      y: redo,
      t: () => say(timeMsg()),
      h: () => say(T('help')),
      e: askFinish,
    };
    const fn = map[k];
    if (!fn) return false;
    interrupt(fn);
    return true;
  });

  const q = session.exam.questions[session.current];
  const kind = questionKind(q);
  const parts = session.answers[q.id] ?? [];
  const left = timeLeft(session, now);

  return (
    <div className="exam" role="region" aria-label={ui(L(), 'examRegion')} lang={L()}>
      {(outside || isPaused) && (
        <div className="exam-lock" role="alertdialog" aria-modal="true" aria-labelledby="exam-lock-title">
          <h2 id="exam-lock-title">{ui(L(), 'lockTitle')}</h2>
          <p>{ui(L(), 'lockText')}</p>
          <button autoFocus onClick={() => void enterExamLock()}>
            {ui(L(), 'lockBack')}
          </button>
        </div>
      )}
      <header className="bar">
        <div>
          <strong>{session.exam.title}</strong>
          <span className="who">
            {session.student.name || 'Candidate'} {session.student.candidate && `· ${session.student.candidate}`}
          </span>
        </div>
        <div className={`clock ${left < 5 * 60000 ? 'low' : ''}`}>{fmtClock(left)}</div>
      </header>

      <nav className="qnav" aria-label="Questions">
        {session.exam.questions.map((qq, i) => {
          const n = (session.answers[qq.id] ?? []).filter((p) => p.status === 'done').length;
          return (
            <button
              key={qq.id}
              aria-current={i === session.current ? 'step' : undefined}
              className={i === session.current ? 'cur' : n ? 'has' : ''}
              onClick={() => interrupt(() => go(i))}
              aria-label={`Question ${i + 1}, ${n ? 'answered' : 'no answer'}`}
            >
              {i + 1}
            </button>
          );
        })}
      </nav>

      <div className="examgrid">
        <div>
          <section className="question" aria-labelledby="qh">
            <h2 id="qh">
              {ui(L(), 'questionOf', { n: session.current + 1, total: session.exam.questions.length })}
              {q.marks !== undefined && <span className="marks"> · {q.marks === 1 ? ui(L(), 'oneMarkTag') : ui(L(), 'marksTag', { marks: q.marks })}</span>}
              {q.section && <span className="marks"> · {q.section}</span>}
            </h2>
            <p className="qtext" dangerouslySetInnerHTML={{ __html: renderQuestionHtml(q.text) }} />
            {kind === 'mcq' && q.options && (
              <ol className="options" type="A">
                {q.options.map((o, i) => (
                  <li key={i} className={parts.some((p) => p.plain.startsWith(`(${optionLetter(i)})`)) ? 'chosen' : ''}>
                    <button type="button" className="optbtn" onClick={() => interrupt(() => choose(i))} dangerouslySetInnerHTML={{ __html: renderQuestionHtml(o) }} />
                  </li>
                ))}
              </ol>
            )}
            {kind === 'truefalse' && (
              <div className="tfbtns">
                {[true, false].map((v) => (
                  <button type="button" key={String(v)} className={parts.some((p) => p.plain === (v ? 'True' : 'False')) ? 'chosen' : ''} onClick={() => interrupt(() => chooseTF(v))}>
                    {T(v ? 'trueWord' : 'falseWord')}
                  </button>
                ))}
              </div>
            )}
          </section>

          <StatusLight state={state} level={level} lang={L()} />

          <section className="answer" aria-labelledby="ah">
            <h3 id="ah">
              {ui(L(), 'yourAnswer')} {session.mode === 'math' && <span className="marks">· {ui(L(), 'mathsModeTag')}</span>}
            </h3>
            {parts.length === 0 && <p className="empty">{ui(L(), 'noAnswerYet')}</p>}
            <ol className="parts">
              {parts.map((p, i) => (
                <li key={p.id} className={p.status}>
                  <div className="written">
                    {p.pieces.map((pc, j) =>
                      pc.kind === 'text' ? <span key={j}>{pc.text} </span> : <span key={j} className="m" dangerouslySetInnerHTML={{ __html: renderMath(pc.latex, pc.display) + ' ' }} />,
                    )}
                  </div>
                  <details>
                    <summary>{ui(L(), 'partDetails', { n: i + 1 })}</summary>
                    <dl>
                      <dt>{ui(L(), 'heard')}</dt>
                      <dd>{p.raw}</dd>
                      <dt>LaTeX</dt>
                      <dd>
                        <code>{p.latex}</code>
                      </dd>
                      <dt>{ui(L(), 'engine')}</dt>
                      <dd>
                        {p.model}, {p.seconds}s audio, {p.sttMs} ms to write
                      </dd>
                    </dl>
                  </details>
                </li>
              ))}
            </ol>
            {kind !== 'mcq' && kind !== 'truefalse' && (
              <div className="typebox">
                <label htmlFor="typed">{ui(L(), 'typeAnswer')}</label>
                <textarea id="typed" rows={3} value={draft} onChange={(e) => {
                    draftRef.current = e.target.value;
                    setDraft(e.target.value);
                  }} onKeyDown={onTypeKey} aria-describedby="typed-hint" spellCheck={false} />
                <p id="typed-hint" className="hint">{ui(L(), 'typeHint')}</p>
              </div>
            )}
          </section>
        </div>
        <aside>
          <h3>{ui(L(), 'conversation')}</h3>
          <Chat lines={lines} you={ui(L(), 'you')} />
        </aside>
      </div>

      <details className="helper" lang={L()}>
        <summary>{ui(L(), 'helper')}</summary>
        <p className="hint">{ui(L(), 'helperKeys')}</p>
        <div className="toolbar">
          <button onClick={() => interrupt(readQuestion)}>{ui(L(), 'readQuestion')}</button>
          <button onClick={() => interrupt(readAnswer)}>{ui(L(), 'readAnswer')}</button>
          <button onClick={() => interrupt(undo)}>{ui(L(), 'removeLast')}</button>
          <button onClick={() => interrupt(() => go(sref.current.current - 1))}>{ui(L(), 'previous')}</button>
          <button onClick={() => interrupt(() => go(sref.current.current + 1))}>{ui(L(), 'next')}</button>
          <button className="danger" onClick={() => interrupt(askFinish)}>
            {ui(L(), 'endExam')}
          </button>
        </div>
      </details>
    </div>
  );
}
