import { useEffect, useRef, useState } from 'react';
import { earcons, recorder, speaker } from '../voice/instance';
import type { Recording } from '../voice/recorder';

export type TakeKind = 'answer' | 'command';

interface Options {
  enabled: boolean;
  /** Space take. */
  onAnswer?: (rec: Recording) => void;
  /** Ctrl take. */
  onCommand?: (rec: Recording) => void;
  /** Other keys (Enter, arrows, letters). Return true if handled. */
  onKey?: (e: KeyboardEvent) => boolean | void;
}

const HOLD_MS = 400;

/**
 * Hold Space to speak (or tap to start and tap to stop). Hold Ctrl to speak a command.
 * Used by the voice form and the guide. The exam screen has its own copy with more rules.
 */
export function useHoldToTalk({ enabled, onAnswer, onCommand, onKey }: Options) {
  const [recording, setRecording] = useState<TakeKind | null>(null);
  const kind = useRef<TakeKind | null>(null);
  const downAt = useRef(0);
  const holding = useRef(false);
  const opts = useRef({ onAnswer, onCommand, onKey });
  opts.current = { onAnswer, onCommand, onKey };

  useEffect(() => {
    if (!enabled) return;
    const isField = (t: EventTarget | null) =>
      t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));

    const start = async (k: TakeKind) => {
      if (recorder.recording) return;
      speaker.stop();
      try {
        await recorder.start();
        kind.current = k;
        if (k === 'command') earcons.command();
        else earcons.start();
        setRecording(k);
      } catch {
        earcons.error();
      }
    };
    const stop = async (cancel = false) => {
      const k = kind.current;
      if (!recorder.recording || !k) return;
      kind.current = null;
      setRecording(null);
      const rec = await recorder.stop();
      if (cancel) return;
      earcons.stop();
      if (k === 'answer') opts.current.onAnswer?.(rec);
      else opts.current.onCommand?.(rec);
    };

    const onDown = (e: KeyboardEvent) => {
      if (isField(e.target)) return;
      if (e.key === 'Control') {
        if (!e.repeat && !recorder.recording && opts.current.onCommand) void start('command');
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) {
        if (kind.current === 'command') void stop(true);
        return;
      }
      if (e.code === 'Space' && opts.current.onAnswer) {
        e.preventDefault();
        if (e.repeat) return;
        if (kind.current === 'answer') {
          holding.current = false;
          void stop();
        } else if (!recorder.recording) {
          downAt.current = Date.now();
          holding.current = true;
          void start('answer');
        }
        return;
      }
      if (e.repeat || recorder.recording) return;
      if (opts.current.onKey?.(e)) e.preventDefault();
    };
    const onUp = (e: KeyboardEvent) => {
      if (isField(e.target)) return;
      if (e.key === 'Control' && kind.current === 'command') {
        void stop();
        return;
      }
      if (e.code === 'Space' && opts.current.onAnswer) {
        e.preventDefault();
        if (holding.current && kind.current === 'answer' && Date.now() - downAt.current > HOLD_MS) void stop();
        holding.current = false;
      }
    };
    const onBlur = () => {
      if (kind.current) void stop(true);
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', onBlur);
      if (kind.current) void stop(true);
    };
  }, [enabled]);

  return { recording };
}
