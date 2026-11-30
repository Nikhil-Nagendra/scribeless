import { useEffect, useRef, useState } from 'react';
import { formatTranscript } from '../lib/math';
import { COMMANDS, matchCommand } from '../lib/commands';
import { takeToText } from '../voice/dictate';
import { useHoldToTalk } from './useHoldToTalk';
import { speakPieces } from './speech';
import { renderMath } from '../store/export';
import type { Exam } from '../exam/types';
import type { Piece } from '../lib/math';
import type { Recording } from '../voice/recorder';

interface Props {
  exam: Exam;
  onStart: () => void;
  announce: (msg: string, speak?: boolean) => Promise<void>;
}

interface Step {
  title: string;
  text: string;
  practice?: 'answer' | 'command';
}

/** The guide steps. Written in ASD-STE100 style: short sentences, one instruction each. */
export function guideSteps(exam: Exam): Step[] {
  return [
    {
      title: 'Welcome',
      text:
        'Welcome to Scribeless. This short guide tells you how to write your exam by voice. ' +
        'Press Enter to go to the next step. Press Backspace to go back. Press R to hear a step again. Press S to skip the guide.',
    },
    {
      title: 'Write an answer: hold Space',
      text:
        'To write an answer, hold the space bar and speak. Release the space bar when you finish. ' +
        'A rising tone tells you that the app listens. A falling tone tells you that it stopped. ' +
        'The app writes your exact words. It does not change them. Then it reads them back to you.',
    },
    {
      title: 'Give a command: hold Ctrl',
      text:
        'To give a command, hold the control key and speak. Release it when you finish. A low tone tells you that the app listens for a command. ' +
        'Commands are never written in your answer. ' +
        'Say "read question", "read answer", "next question", "previous question", "go to question 3", "undo", "time left", "help", or "end exam".',
    },
    {
      title: 'Maths',
      text:
        'In text mode, say "math" before maths and "end math" after it. For example: the answer is math x equals 2 end math. ' +
        'To write only maths, hold control and say "maths mode". Say "text mode" to go back. ' +
        'You can say "squared", "over", "square root of", and "end root". The app uses fixed rules, so the same words always give the same maths.',
    },
    {
      title: 'Fix a mistake',
      text:
        'If the app writes something wrong, hold control and say "undo". This removes the last part. Then say it again. ' +
        'Say "put back" to restore the part. The app keeps your recordings, so a person can check them later.',
    },
    {
      title: 'Practice: write an answer',
      practice: 'answer',
      text: 'Now practise. Hold the space bar and say a short sentence. This practice is not saved. Press Enter when you are ready to go on.',
    },
    {
      title: 'Practice: give a command',
      practice: 'command',
      text: 'Now hold the control key and say a command. For example, say "read question". Nothing happens in this practice. The app tells you which command it heard. Press Enter to go on.',
    },
    {
      title: 'Ready',
      text:
        `The exam is ${exam.title}. It has ${exam.questions.length} questions. You have ${exam.durationMinutes} minutes. ` +
        'The timer starts when you press Enter. The app then reads question 1 to you. Good luck.',
    },
  ];
}

export function Guide({ exam, onStart, announce }: Props) {
  const steps = guideSteps(exam);
  const [i, setI] = useState(0);
  const [busy, setBusy] = useState(false);
  const [practice, setPractice] = useState<{ raw: string; pieces?: Piece[]; command?: string } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const step = steps[i];

  useEffect(() => {
    ref.current?.focus();
    setPractice(null);
    void announce(`Step ${i + 1} of ${steps.length}. ${step.title}. ${step.text}`);
    // Speak when the step changes.
  }, [i]); // eslint-disable-line react-hooks/exhaustive-deps

  const next = () => (i < steps.length - 1 ? setI(i + 1) : onStart());
  const back = () => i > 0 && setI(i - 1);

  const onAnswer = async (rec: Recording) => {
    if (step.practice !== 'answer') return void announce('In this step, press Enter to go on. You can practise in step 6.');
    setBusy(true);
    try {
      const r = await takeToText(rec);
      if (!r) return void announce('I heard no speech. Hold the space bar and try again.');
      const f = formatTranscript(r.text, 'text');
      setPractice({ raw: r.text, pieces: f.pieces });
      void announce(`Written. ${speakPieces(f.pieces)}. Good. Press Enter to go on, or try again.`);
    } finally {
      setBusy(false);
    }
  };

  const onCommand = async (rec: Recording) => {
    setBusy(true);
    try {
      const r = await takeToText(rec);
      if (!r) return void announce('I heard no command. Hold control and try again.');
      const m = matchCommand(r.text);
      if (step.practice === 'command') {
        const c = m ? COMMANDS.find((x) => x.command === m.command) : undefined;
        setPractice({ raw: r.text, command: c ? c.say : m ? m.command : undefined });
        void announce(
          m ? `I heard the command: ${c ? c.say : m.command}. ${c ? c.does : ''} Good. Press Enter to go on.` : `I did not understand: ${r.text}. Try again.`,
        );
        return;
      }
      // Outside practice, a few commands work in the guide too.
      if (m?.command === 'next') next();
      else if (m?.command === 'previous') back();
      else if (m?.command === 'help' || m?.command === 'read-question') void announce(step.text);
      else void announce('In the guide, press Enter to go on, or hold control and say "next".');
    } finally {
      setBusy(false);
    }
  };

  const onKey = (e: KeyboardEvent) => {
    if (busy) return false;
    const k = e.key.toLowerCase();
    if (k === 'enter' || k === 'arrowright') next();
    else if (k === 'backspace' || k === 'arrowleft') back();
    else if (k === 'r') void announce(step.text);
    else if (k === 's') onStart();
    else return false;
    return true;
  };

  const { recording } = useHoldToTalk({ enabled: true, onAnswer: (r) => void onAnswer(r), onCommand: (r) => void onCommand(r), onKey });

  return (
    <main className="guide" ref={ref} tabIndex={-1} role="application" aria-label="Guide. Press Enter for the next step. Press S to skip.">
      <p className="hint">
        Guide · step {i + 1} of {steps.length}
      </p>
      <progress max={steps.length} value={i + 1} aria-hidden="true" />
      <h1>{step.title}</h1>
      <p className="gtext">{step.text}</p>
      {step.title.startsWith('Give a command') && (
        <table className="cmdtable">
          <tbody>
            {COMMANDS.map((c) => (
              <tr key={c.command}>
                <th scope="row">“{c.say}”</th>
                <td>{c.does}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {step.practice && (
        <div className="practice" aria-live="off">
          <p>
            <strong>{recording ? 'Listening…' : busy ? 'Writing…' : step.practice === 'answer' ? 'Hold Space and speak.' : 'Hold Ctrl and speak.'}</strong>
          </p>
          {practice?.pieces && (
            <p className="written">
              {practice.pieces.map((pc, j) =>
                pc.kind === 'text' ? <span key={j}>{pc.text} </span> : <span key={j} dangerouslySetInnerHTML={{ __html: renderMath(pc.latex) + ' ' }} />,
              )}
            </p>
          )}
          {practice && !practice.pieces && (
            <p>
              Heard “{practice.raw}” → {practice.command ? <strong>{practice.command}</strong> : 'not a command'}
            </p>
          )}
        </div>
      )}
      <div className="toolbar">
        <button onClick={back} disabled={i === 0}>
          Back
        </button>
        <button onClick={() => void announce(step.text)}>Repeat (R)</button>
        <button className="primary" onClick={next}>
          {i === steps.length - 1 ? 'Start the exam (Enter)' : 'Next (Enter)'}
        </button>
        <button onClick={onStart}>Skip the guide (S)</button>
      </div>
    </main>
  );
}
