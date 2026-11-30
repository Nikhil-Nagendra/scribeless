import { useEffect, useRef, useState } from 'react';
import { cleanCandidate, cleanName } from '../lib/fields';
import { takeToText } from '../voice/dictate';
import { useHoldToTalk } from './useHoldToTalk';
import type { Recording } from '../voice/recorder';

interface Props {
  name: string;
  candidate: string;
  setName: (v: string) => void;
  setCandidate: (v: string) => void;
  examTitle: string;
  onDone: () => void;
  announce: (msg: string, speak?: boolean) => Promise<void>;
}

type Step = 'name' | 'candidate' | 'review';

/** Read a code one character at a time, so the student can check it. */
const spell = (s: string) => s.split('').join(' ');

/**
 * Voice sign-in. The app asks each question aloud. The student holds Space and answers.
 * Enter accepts. A helper can also type in the fields above.
 */
export function VoiceForm({ name, candidate, setName, setCandidate, examTitle, onDone, announce }: Props) {
  const [step, setStep] = useState<Step>('name');
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const values = useRef({ name, candidate });
  values.current = { name, candidate };

  const prompt = (s: Step) => {
    const v = values.current;
    if (s === 'name')
      return announce(
        v.name
          ? `Your name is ${v.name}. Press Enter if this is correct. Or hold the space bar and say your name again.`
          : 'The voice is ready. Voice sign-in. What is your name? Hold the space bar, say your name, then release. Press Enter to skip.',
      );
    if (s === 'candidate')
      return announce(
        v.candidate
          ? `Your candidate number is ${spell(v.candidate)}. Press Enter if this is correct. Or hold the space bar and say it again.`
          : 'What is your candidate number? Hold the space bar and say it, one digit at a time. Press Enter to skip.',
      );
    return announce(
      `Please check. Name: ${v.name || 'not given'}. Candidate number: ${v.candidate ? spell(v.candidate) : 'not given'}. Exam: ${examTitle}. ` +
        'Press Enter to continue to a short guide. Press Backspace to change your answers.',
    );
  };

  useEffect(() => {
    ref.current?.focus();
    void prompt(step);
    // Speak the prompt only when the step changes.
  }, [step]);

  const onAnswer = async (rec: Recording) => {
    if (step === 'review') return;
    setBusy(true);
    try {
      const r = await takeToText(rec);
      if (!r) return void announce('I heard no speech. Hold the space bar and try again.');
      if (step === 'name') {
        const v = cleanName(r.text);
        setName(v);
        void announce(`I heard: ${v}. Press Enter if this is correct. Or hold the space bar and say it again.`);
      } else {
        const v = cleanCandidate(r.text);
        setCandidate(v);
        void announce(v ? `I heard: ${spell(v)}. Press Enter if this is correct. Or hold the space bar and say it again.` : 'I did not hear a number. Try again.');
      }
    } catch {
      void announce('Speech-to-text failed. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const onKey = (e: KeyboardEvent) => {
    if (busy) return false;
    if (e.key === 'Enter') {
      if (step === 'name') setStep('candidate');
      else if (step === 'candidate') setStep('review');
      else onDone();
      return true;
    }
    if (e.key === 'Backspace') {
      if (step === 'name') void prompt('name');
      else setStep(step === 'review' ? 'candidate' : 'name');
      return true;
    }
    if (e.key.toLowerCase() === 'r') {
      void prompt(step);
      return true;
    }
    return false;
  };

  const { recording } = useHoldToTalk({ enabled: true, onAnswer: (r) => void onAnswer(r), onKey });

  return (
    <div className="voiceform" ref={ref} tabIndex={-1} role="application" aria-label="Voice sign-in. Hold space to answer. Press Enter to accept.">
      <h3>Voice sign-in</h3>
      <ol className="steps">
        <li aria-current={step === 'name' ? 'step' : undefined}>Name: {name || <em>not given</em>}</li>
        <li aria-current={step === 'candidate' ? 'step' : undefined}>Candidate number: {candidate || <em>not given</em>}</li>
        <li aria-current={step === 'review' ? 'step' : undefined}>Check and continue</li>
      </ol>
      <p className="hint">
        {recording ? 'Listening…' : busy ? 'Writing…' : 'Hold Space to answer · Enter to accept · Backspace to go back · R to repeat'}
      </p>
      <div className="toolbar">
        <button onClick={() => void prompt(step)}>Repeat question</button>
        <button className="primary" onClick={() => onKey(new KeyboardEvent('keydown', { key: 'Enter' }))}>
          {step === 'review' ? 'Continue to the guide' : 'Accept and next'}
        </button>
      </div>
    </div>
  );
}
