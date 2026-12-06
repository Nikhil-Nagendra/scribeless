// Takes from a real run (6 Dec 2026). Whisper cuts "math ... end math" at pauses and hears "end" as "and".
import { describe, expect, it } from 'vitest';
import { formatTranscript } from './transcript';

describe('maths markers split across takes', () => {
  it('writes a take that ends with "and math" as maths when the start marker was cut off', () => {
    expect(formatTranscript('2 x equals 11 minus 3 and Math.', 'text').latex).toBe('$2x=11-3$.');
  });

  it('keeps the normal case', () => {
    expect(formatTranscript('Math. 2 x plus 3 equals 11 and Math.', 'text').latex).toBe('$2x+3=11$.');
  });

  it('writes a take that starts with "math" and has no end marker as maths', () => {
    expect(formatTranscript('Math. 2 x equals 8', 'text').latex).toBe('$2x=8$');
  });

  it('keeps prose that uses the words', () => {
    expect(formatTranscript('I like art and math.', 'text').latex).toBe('I like art and math.');
    expect(formatTranscript('Math is my favourite subject.', 'text').latex).toBe('Math is my favourite subject.');
    expect(formatTranscript('The end. Math is fun.', 'text').latex).toBe('The end. Math is fun.');
  });

  it('removes the markers in maths mode and reports the close', () => {
    const r = formatTranscript('Math. x equals 4 and Math.', 'math');
    expect(r.latex).toBe('$x=4$');
    expect(r.closed).toBe(true);
    expect(formatTranscript('x equals 8 divided by 2', 'math').closed).toBe(false);
  });
});
