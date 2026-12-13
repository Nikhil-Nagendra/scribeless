import { useEffect, useRef } from 'react';
import { turns } from '../voice/converse';
import { live, speaker } from '../voice/instance';

/**
 * Optional keys. The app works with voice alone. Keys help in a noisy room:
 * hold Space = this take is an answer; hold Ctrl = this take is a command (when the admin allows it).
 * Escape stops the voice. onKey gets other keys (return true when handled).
 */
export function useTurnKeys(onKey?: (e: KeyboardEvent) => boolean | void, onCtrl?: () => boolean) {
  const ref = useRef(onKey);
  ref.current = onKey;
  // A screen can give Ctrl its own meaning (the guide: skip and start the exam). Return true when handled.
  const ctrlRef = useRef(onCtrl);
  ctrlRef.current = onCtrl;
  useEffect(() => {
    const isField = (t: EventTarget | null) =>
      t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(t.tagName));
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Control') {
        if (!e.repeat && !e.altKey && !e.metaKey && !e.shiftKey && ctrlRef.current?.()) return;
        // Ctrl interrupts the voice and listens for a command, if the admin turned it on.
        if (live.settings.ctrlCommands && !e.repeat && !e.altKey && !e.metaKey && !e.shiftKey) void turns.keyDown('command');
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) {
        // Ctrl plus another key is a browser shortcut. Cancel the command take.
        if (turns.manualKind === 'command') void turns.keyUp(true);
        return;
      }
      if (e.code === 'Space' && !isField(e.target)) {
        e.preventDefault();
        if (!e.repeat) void turns.keyDown('answer');
        return;
      }
      if (e.repeat || isField(e.target)) return;
      if (e.key === 'Escape') {
        speaker.stop();
        return;
      }
      if (ref.current?.(e)) e.preventDefault();
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === 'Control' && turns.manualKind === 'command') void turns.keyUp();
      else if (e.code === 'Space' && turns.manualKind === 'answer') {
        e.preventDefault();
        void turns.keyUp();
      }
    };
    const blur = () => {
      if (turns.manualKind) void turns.keyUp(true);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, []);
}
