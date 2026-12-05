import { useEffect, useRef } from 'react';

export type Line = { who: 'app' | 'you'; text: string };
import type { TurnState } from '../voice/converse';
export type { TurnState };

const LABEL: Record<TurnState, string> = {
  idle: 'Ready',
  speaking: 'Speaking…',
  listening: 'Listening. Speak now',
  hearing: 'Hearing you…',
  writing: 'Writing…',
  'manual-answer': 'Recording answer (Space)',
  'manual-command': 'Recording command (Ctrl)',
  'mic-off': 'Microphone not working. The answers are saved.',
};

/** Big status light. The student hears tones; a sighted helper sees this. */
export function StatusLight({ state, level }: { state: TurnState; level: number }) {
  const on = state === 'listening' || state === 'hearing' || state.startsWith('manual');
  return (
    <div className={`statuslight ${state}`} aria-hidden="true">
      <span className="orb" style={{ transform: `scale(${on ? 1 + Math.min(1, level * 8) * 0.5 : 1})` }} />
      <span>{LABEL[state]}</span>
    </div>
  );
}

/** The conversation, as text. The voice says the same words. */
export function Chat({ lines }: { lines: Line[] }) {
  const end = useRef<HTMLLIElement>(null);
  useEffect(() => {
    // Newer browsers return a Promise from scrollIntoView. An effect must not return it.
    void end.current?.scrollIntoView({ block: 'nearest' });
  }, [lines.length]);
  return (
    <ol className="chat" aria-label="Conversation" aria-live="off">
      {lines.map((l, i) => (
        <li key={i} className={l.who}>
          <span className="who">{l.who === 'app' ? 'Scribeless' : 'You'}</span>
          <span>{l.text}</span>
        </li>
      ))}
      <li ref={end} className="end" aria-hidden="true" />
    </ol>
  );
}
