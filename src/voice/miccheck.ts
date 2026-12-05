// Microphone test for the setup page. Pure, so tests can drive it with numbers.
import type { MicProblem } from './recorder';

export type MicVerdict = 'silent' | 'quiet' | 'clipping' | 'ok';

/** Collects frame levels while the helper says something, then judges the input. */
export class MicCheck {
  frames = 0;
  voiced = 0;
  clipped = 0;
  maxRms = 0;
  private frameMs: number;
  constructor(frameMs = 21) {
    this.frameMs = frameMs;
  }
  push(rms: number, peak: number) {
    this.frames++;
    if (rms > this.maxRms) this.maxRms = rms;
    if (rms > 0.015) this.voiced++;
    if (peak >= 0.98) this.clipped++;
  }
  /** Heard at least 0.3 s of sound that could be speech. */
  get heardSpeech() {
    return this.voiced * this.frameMs >= 300;
  }
  verdict(): MicVerdict {
    if (!this.heardSpeech) return 'silent';
    // More than 3% of the sound is at full scale: the voice is distorted.
    if (this.clipped / Math.max(1, this.voiced) > 0.03) return 'clipping';
    if (this.maxRms < 0.04) return 'quiet';
    return 'ok';
  }
}

/** What the helper reads after the test. */
export const VERDICT_TEXT: Record<MicVerdict, string> = {
  ok: 'The microphone works. The level is good.',
  silent: 'No sound came in. Check that the microphone is plugged in and not muted, or choose another microphone. Then test again.',
  quiet: 'The sound is very quiet. Move the microphone closer to the mouth, or turn up the input volume. Then test again.',
  clipping: 'The sound is too loud and distorted. Move the microphone a little away from the mouth, or turn down the input volume. Then test again.',
};

/** What the helper reads when the microphone does not open. */
export const PROBLEM_TEXT: Record<MicProblem, string> = {
  denied: 'The browser blocked the microphone. Click the microphone or lock icon in the address bar, allow the microphone, then test again.',
  missing: 'No microphone found. Plug one in, then test again.',
  busy: 'Another app is using the microphone (for example a video call). Close it, then test again.',
  lost: 'The microphone was disconnected. Plug it in again, then test again.',
  other: 'The microphone did not open. Try another microphone or reload the page.',
};

/** Name for a microphone in the list. Browsers hide names until the microphone is allowed. */
export function micLabel(d: { deviceId: string; label: string }, i: number): string {
  return d.label || `Microphone ${i + 1}`;
}

/** Input devices to offer. "default" and "communications" are aliases of real devices, so drop them. */
export function micChoices<T extends { kind: string; deviceId: string }>(list: T[]): T[] {
  return list.filter((d) => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications');
}
