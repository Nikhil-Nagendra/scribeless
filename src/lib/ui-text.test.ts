import { describe, expect, it } from 'vitest';
import { COMMANDS } from './commands';
import { applySpokenPunctuation } from './punctuation';
import { COMMAND_DOES, PUNCT_SAY, ui } from './ui-text';

const OTHER = ['hi', 'kn', 'ta', 'te'] as const;

describe('screen text in each language', () => {
  it('describes every command', () => {
    for (const l of OTHER) for (const c of new Set(COMMANDS.map((x) => x.command))) expect(COMMAND_DOES[l][c], `${l} ${c}`).toBeTruthy();
  });

  it('helper controls are not English', () => {
    for (const l of OTHER) {
      for (const k of ['helper', 'readQuestion', 'readAnswer', 'removeLast', 'previous', 'next', 'endExam', 'skip', 'commands'] as const) {
        expect(ui(l, k)).not.toBe(ui('en', k));
        expect(ui(l, k)).not.toMatch(/^[\x20-\x7e]+$/);
      }
    }
  });

  it('every punctuation phrase shown is one the app understands', () => {
    for (const [l, list] of Object.entries(PUNCT_SAY)) {
      for (const [mark, say] of list) {
        const out = applySpokenPunctuation(`aa ${say} bb`);
        expect(out, `${l} ${say}`).not.toContain(say);
        if (mark !== '¶') expect(out, `${l} ${say}`).toContain(mark);
        else expect(out).toContain('\n');
      }
    }
  });
});
