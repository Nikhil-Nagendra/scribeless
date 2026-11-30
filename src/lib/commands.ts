// Voice commands. A take is a command only when ALL of it matches one phrase.
// Then the app does the action and writes nothing. Any other take is the answer.

export type Command =
  | 'read-answer'
  | 'read-last'
  | 'read-question'
  | 'next'
  | 'previous'
  | 'undo'
  | 'redo'
  | 'math-mode'
  | 'text-mode'
  | 'time'
  | 'help'
  | 'play-audio';

const PHRASES: Record<string, Command> = {
  'read back': 'read-answer',
  'read answer': 'read-answer',
  'read my answer': 'read-answer',
  'read last': 'read-last',
  'read last part': 'read-last',
  'read question': 'read-question',
  'read the question': 'read-question',
  'repeat question': 'read-question',
  'next question': 'next',
  'previous question': 'previous',
  'go back': 'previous',
  'undo': 'undo',
  'delete last': 'undo',
  'delete last part': 'undo',
  'redo': 'redo',
  'math mode': 'math-mode',
  'maths mode': 'math-mode',
  'text mode': 'text-mode',
  'time left': 'time',
  'how much time': 'time',
  'help': 'help',
  'play audio': 'play-audio',
  'play my audio': 'play-audio',
};

export const COMMAND_PHRASES = Object.keys(PHRASES);

/** Return the command for a take, or null. Optional prefix word: "scribe" or "command". */
export function matchCommand(raw: string): Command | null {
  const norm = raw
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(scribe|command|scribeless)\s+/, '')
    .replace(/\s+please$/, '');
  return PHRASES[norm] ?? null;
}
