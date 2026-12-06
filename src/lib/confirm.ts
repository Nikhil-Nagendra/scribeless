// Yes / no answers in five languages. Used during sign-in only.
// Exam-time commands stay in commands.ts.

import { speechWords } from './indic';
import { matchCommand } from './commands';

const phrases = (list: string) =>
  list
    .split(',')
    .map((p) => speechWords(p))
    .filter((w) => w.length);

export const AFFIRM: string[][] = phrases(`
  yes, yeah, yep, yup, ya, yah, ok, okay, o k, sure, correct, right, that's right, that is right, it is right, fine, good, great,
  perfect, alright, all right, done, next, go ahead, go on, proceed, continue, carry on, move on, confirm, confirmed, true, exactly,
  absolutely, of course, yes please,
  हाँ, हां, हा, जी, जी हाँ, हाँ जी, ठीक, ठीक है, सही, सही है, अगला, आगे, चलो, बिल्कुल, ओके, यस,
  haan, haa, ji, hanji, theek hai, thik hai, sahi, agla, aage,
  ಹೌದು, ಹೂಂ, ಸರಿ, ಸರಿ ಇದೆ, ಮುಂದೆ, ಮುಂದಿನದು, ಓಕೆ, ಯೆಸ್,
  ஆமாம், ஆம், ஆமா, சரி, சரியானது, அடுத்து, அடுத்தது, ஓகே, எஸ்,
  అవును, ఔను, అవునండి, సరే, సరైనది, తరువాత, తర్వాత, ఓకే, ఎస్, హా
`);

export const NEGATE: string[][] = phrases(`
  no, nope, nah, wrong, incorrect, not correct, not right, that's wrong, change, again, redo,
  नहीं, नही, ना, नो, गलत, ग़लत, nahi, nahin, galat,
  ಇಲ್ಲ, ಬೇಡ, ತಪ್ಪು, ನೋ,
  இல்லை, இல்ல, தப்பு, தவறு, வேண்டாம், நோ,
  కాదు, లేదు, తప్పు, వద్దు, నో
`);

const FILLERS: string[][] = phrases('please, thank you, thanks, sir, madam, it is, that is, is, it');

export type Reply = { kind: 'yes' } | { kind: 'no' } | { kind: 'value'; value: string } | { kind: 'unclear' };

const at = (ws: string[], p: string[], i: number) => p.every((x, j) => ws[i + j] === x);
const has = (ws: string[], set: string[][]) => ws.some((_, i) => set.some((p) => at(ws, p, i)));

/** True when whole phrases from the sets cover every word. */
function covered(ws: string[]): boolean {
  const all = [...AFFIRM, ...FILLERS];
  const ok: boolean[] = [true];
  for (let i = 0; i < ws.length; i++) {
    if (!ok[i]) continue;
    for (const p of all) if (at(ws, p, i)) ok[i + p.length] = true;
  }
  return !!ok[ws.length];
}

/**
 * Read a reply to a confirmation question. Fixed order:
 * all affirm words -> yes; any negate word -> no; a parsed new value -> value; a short affirm phrase -> yes; else unclear.
 */
export function readReply(text: string, parse: (raw: string) => string | null): Reply {
  const ws = speechWords(text);
  if (!ws.length) return { kind: 'unclear' };
  const c = matchCommand(text)?.command;
  if (covered(ws) || c === 'yes' || c === 'next') return { kind: 'yes' };
  if (has(ws, NEGATE)) return { kind: 'no' };
  const value = parse(text);
  if (value) return { kind: 'value', value };
  if (ws.length <= 5 && has(ws, AFFIRM)) return { kind: 'yes' };
  return { kind: 'unclear' };
}

export const isAffirmative = (text: string): boolean => readReply(text, () => null).kind === 'yes';
