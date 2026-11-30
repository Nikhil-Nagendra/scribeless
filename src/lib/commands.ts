// Voice commands. The student holds Ctrl and speaks a command.
// Command takes never go into the answer. Answer takes (Space) are never read as commands.

export type Command =
  | 'read-answer'
  | 'read-last'
  | 'read-question'
  | 'next'
  | 'previous'
  | 'goto'
  | 'undo'
  | 'redo'
  | 'math-mode'
  | 'text-mode'
  | 'time'
  | 'help'
  | 'play-audio'
  | 'finish'
  | 'yes'
  | 'no'
  | 'stop';

export interface CommandMatch {
  command: Command;
  /** Question number for "go to question N" (1-based). */
  n?: number;
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1, won: 1, first: 1, two: 2, to: 2, too: 2, second: 2, three: 3, third: 3, four: 4, for: 4, fourth: 4,
  five: 5, fifth: 5, six: 6, sixth: 6, seven: 7, seventh: 7, eight: 8, eighth: 8, nine: 9, ninth: 9, ten: 10, tenth: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
};

/** One table of command phrases. The help text and the guide use it too. */
export const COMMANDS: { command: Command; say: string; does: string }[] = [
  { command: 'read-question', say: 'read question', does: 'Reads the question again.' },
  { command: 'read-answer', say: 'read answer', does: 'Reads your full answer.' },
  { command: 'read-last', say: 'read last', does: 'Reads the last part of your answer.' },
  { command: 'next', say: 'next question', does: 'Goes to the next question.' },
  { command: 'previous', say: 'previous question', does: 'Goes to the previous question.' },
  { command: 'goto', say: 'go to question 3', does: 'Goes to that question.' },
  { command: 'undo', say: 'undo', does: 'Removes the last part of your answer.' },
  { command: 'redo', say: 'put back', does: 'Puts back the part that you removed.' },
  { command: 'math-mode', say: 'maths mode', does: 'All that you say is written as maths.' },
  { command: 'text-mode', say: 'text mode', does: 'You say words. Say "math" and "end math" around maths.' },
  { command: 'play-audio', say: 'play recording', does: 'Plays your last recording.' },
  { command: 'time', say: 'time left', does: 'Tells the time that is left.' },
  { command: 'stop', say: 'stop', does: 'Stops the voice.' },
  { command: 'help', say: 'help', does: 'Tells the commands.' },
  { command: 'finish', say: 'end exam', does: 'Finishes the exam. The app asks you to say "yes" to confirm.' },
];

export const COMMAND_PHRASES = COMMANDS.map((c) => c.say);

function normalize(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(ok|okay|please|scribe|scribeless|command)\s+/, '')
    .replace(/\s+please$/, '');
}

function questionNumber(words: string[]): number | undefined {
  for (const w of words) {
    if (/^\d{1,3}$/.test(w)) return Number(w);
    if (w in NUMBER_WORDS && w !== 'to' && w !== 'for' && w !== 'too') return NUMBER_WORDS[w];
  }
  // "go to question to" is rare; accept homophones only after "question".
  const qi = words.indexOf('question');
  if (qi >= 0 && words[qi + 1] && words[qi + 1] in NUMBER_WORDS) return NUMBER_WORDS[words[qi + 1]];
  return undefined;
}

/**
 * Find the command in a Ctrl take. The rules are fixed keyword rules, checked in order.
 * Return null when no rule matches. Then the app says that it did not understand.
 */
export function matchCommand(raw: string): CommandMatch | null {
  const t = normalize(raw);
  if (!t) return null;
  const words = t.split(' ');
  const has = (...ws: string[]) => ws.every((w) => words.includes(w));
  const any = (...ws: string[]) => ws.some((w) => words.includes(w));

  if (/^(yes|yeah|yep|confirm|confirmed|yes please|yes finish|yes end|correct)$/.test(t)) return { command: 'yes' };
  if (/^(no|nope|cancel|no thanks|continue|keep going)$/.test(t)) return { command: 'no' };
  // Whisper often hears "end exam" as "and exam".
  if ((any('end', 'and', 'finish', 'submit', 'complete', 'stop') && any('exam', 'test', 'paper')) || t === 'i am done' || t === 'i m done') return { command: 'finish' };
  if (any('stop', 'quiet', 'silence', 'shush') && words.length <= 3) return { command: 'stop' };
  if (any('go', 'goto', 'jump', 'open') && any('question', 'number')) {
    const n = questionNumber(words);
    if (n) return { command: 'goto', n };
  }
  if (/^question \S+$/.test(t)) {
    const n = questionNumber(words);
    if (n) return { command: 'goto', n };
  }
  // Read commands come before "back", so "read back" is not "go back".
  if (any('read', 'repeat', 'say', 'what') && any('question')) return { command: 'read-question' };
  if (any('read', 'repeat') && any('last', 'latest')) return { command: 'read-last' };
  if ((any('read', 'repeat') && any('answer', 'back', 'all', 'everything', 'written')) || t === 'read') return { command: 'read-answer' };
  if (any('play', 'listen') && any('recording', 'audio', 'voice', 'back', 'it')) return { command: 'play-audio' };
  if (any('redo', 'restore') || has('put', 'back')) return { command: 'redo' };
  if (any('undo', 'delete', 'remove', 'erase', 'scratch')) return { command: 'undo' };
  if (any('next', 'forward', 'skip')) return { command: 'next' };
  if (any('previous', 'back') || has('last', 'question')) return { command: 'previous' };
  if (any('math', 'maths', 'mathematics', 'equation') && any('mode', 'on')) return { command: 'math-mode' };
  if (any('text', 'words', 'word', 'normal', 'writing') && any('mode', 'on')) return { command: 'text-mode' };
  if (any('time', 'clock', 'minutes')) return { command: 'time' };
  if (any('help', 'commands', 'options')) return { command: 'help' };
  return null;
}

/** Spoken list of commands, for help and the guide. */
export function commandHelpText(): string {
  return COMMANDS.map((c) => `Say "${c.say}". ${c.does}`).join(' ');
}
