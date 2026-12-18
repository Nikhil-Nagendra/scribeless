// Exam lock: full screen while the exam runs. A browser always lets the user leave full screen
// (Escape), so the app cannot block it. It makes leaving hard (Chrome: hold Escape), covers the
// exam until full screen is back, and writes every exit to the audit log.

type KeyboardLock = { lock?: (keys?: string[]) => Promise<void>; unlock?: () => void };
const keyboard = () => (navigator as unknown as { keyboard?: KeyboardLock }).keyboard;

export const isFullscreen = () => !!document.fullscreenElement;

/** False where the page cannot go full screen (iPhone Safari). There the exam does not wait for it. */
export const fullscreenWorks = () => document.fullscreenEnabled !== false && typeof document.documentElement.requestFullscreen === 'function';

/** Enter full screen. Call it from a click or key press: browsers allow full screen only then. */
export async function enterExamLock(): Promise<boolean> {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    // Chrome: in full screen with the keyboard locked, a quick Escape does not leave; the user must hold it.
    await keyboard()?.lock?.(['Escape']).catch(() => undefined);
    return true;
  } catch {
    return false;
  }
}

export function exitExamLock() {
  keyboard()?.unlock?.();
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
}
