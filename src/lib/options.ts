// Spoken choices for multiple-choice and true/false questions.
// A single letter counts only when the utterance is just the letter, or "option X", "answer is X", "X is correct".
// So "it is a cell" is not option A.

import { fold, parseIndicNumber, speechWords } from './indic';

export const optionLetter = (i: number) => 'ABCDEF'[i];

const LETTER_TABLE: [number, string[]][] = [
  [0, ['a', 'ay', 'eh', 'ae', 'ei', 'ए', 'ऐ', 'अ', 'क', 'ಎ', 'ಏ', 'ஏ', 'எ', 'ఎ', 'ఏ']],
  [1, ['b', 'be', 'bee', 'bi', 'बी', 'ब', 'ख', 'ಬಿ', 'ಬೀ', 'பி', 'பீ', 'బి', 'బీ']],
  [2, ['c', 'see', 'sea', 'si', 'cee', 'सी', 'स', 'ग', 'ಸಿ', 'ಸೀ', 'சி', 'சீ', 'ஸி', 'ஸீ', 'సి', 'సీ']],
  [3, ['d', 'dee', 'di', 'डी', 'द', 'घ', 'ಡಿ', 'ಡೀ', 'டி', 'டீ', 'డి', 'డీ']],
  [4, ['e', 'ee', 'ई', 'इ', 'ಇ', 'ಈ', 'இ', 'ஈ', 'ఇ', 'ఈ']],
  [5, ['f', 'ef', 'eff', 'एफ', 'ಎಫ್', 'எஃப்', 'எப்', 'ఎఫ్']],
];

const ENGLISH_NUMBERS: Record<string, number> = {
  one: 1, first: 1, two: 2, second: 2, three: 3, third: 3, four: 4, fourth: 4, five: 5, fifth: 5, six: 6, sixth: 6,
  // As Whisper writes them after "option" for Indian speakers: "option tree", "option to", "option for".
  won: 1, to: 2, too: 2, tu: 2, tree: 3, free: 3, tri: 3, for: 4, fore: 4, faur: 4,
};

/** Words around the choice that carry no choice: "option", "the answer is", "is correct", "ऑप्शन", "ಆಯ್ಕೆ" ... */
const OPTION_FILLERS = [
  'option', 'options', 'choice', 'answer', 'the', 'is', 'it', 'its', 's', 'i', 'think', 'my', 'correct', 'right', 'number', 'letter',
  'please', 'say', 'choose', 'select', 'pick', 'go', 'with', 'will', 'll', 'am', 'want', 'final', 'okay', 'ok',
  'ऑप्शन', 'आप्शन', 'ओप्शन', 'विकल्प', 'उत्तर', 'जवाब', 'सही', 'है', 'मेरा', 'नंबर', 'वाला', 'hai', 'sahi', 'mera',
  'ಆಪ್ಷನ್', 'ಆಯ್ಕೆ', 'ಉತ್ತರ', 'ಸರಿ', 'ಸರಿಯಾದ', 'ನನ್ನ', 'ಆಗಿದೆ', 'ನಂಬರ್',
  'ஆப்ஷன்', 'ஆப்சன்', 'விருப்பம்', 'பதில்', 'சரியான', 'சரி', 'என்', 'நம்பர்',
  'ఆప్షన్', 'ఎంపిక', 'జవాబు', 'సమాధానం', 'సరైన', 'సరైనది', 'నా', 'నంబర్',
];

const LETTERS = new Map<string, number>();
for (const [i, ws] of LETTER_TABLE) for (const w of ws) LETTERS.set(fold(w), i);
const FILLERS = new Set(OPTION_FILLERS.map(fold));

/** Index (0-based) of the spoken option, or null when unclear or out of range. */
export function matchOption(raw: string, count: number): number | null {
  let ws = speechWords(raw).filter((w) => !FILLERS.has(w));
  // "the third one", "second one": "one" after an ordinal is not a number.
  if (ws.length === 2 && ws[1] === 'one' && /^(?:first|second|third|fourth|fifth|sixth)$/.test(ws[0])) ws = [ws[0]];
  if (ws.length !== 1) return null;
  const w = ws[0];
  let i = LETTERS.get(w);
  if (i === undefined) {
    const n = ENGLISH_NUMBERS[w] ?? parseIndicNumber(w);
    if (n !== undefined) i = n - 1;
  }
  return i !== undefined && i >= 0 && i < count ? i : null;
}

const TRUE_WORDS = new Set(
  ['true', 'tru', 'troo', 'right', 'correct', 'sahi', 'sach', 'satya', 'सही', 'सच', 'सत्य', 'ठीक', 'ट्रू', 'ಸರಿ', 'ನಿಜ', 'ಟ್ರೂ', 'சரி', 'உண்மை', 'ட்ரூ', 'ఒప్పు', 'సరైనది', 'సరి', 'నిజం', 'ట్రూ'].map(fold),
);
const FALSE_WORDS = new Set(
  ['false', 'falls', 'fals', 'wrong', 'incorrect', 'galat', 'jhooth', 'jhoot', 'गलत', 'झूठ', 'असत्य', 'फॉल्स', 'ತಪ್ಪು', 'ಸುಳ್ಳು', 'ಫಾಲ್ಸ್', 'தவறு', 'தப்பு', 'பொய்', 'ஃபால்ஸ்', 'తప్పు', 'అబద్ధం', 'ఫాల్స్'].map(fold),
);
const NEGATIONS = new Set(['not', 'isn', 'nahi', 'nahin', 'नहीं', 'नही', 'ಅಲ್ಲ', 'அல்ல', 'இல்லை', 'కాదు'].map(fold));
const TF_FILLERS = new Set(
  ['it', 'is', 'its', 's', 't', 'the', 'this', 'that', 'statement', 'answer', 'i', 'think', 'say', 'was', 'my', 'option', 'very', 'absolutely', 'definitely', 'completely',
    'है', 'hai', 'यह', 'ये', 'उत्तर', 'ಇದು', 'ಆಗಿದೆ', 'ಉತ್ತರ', 'அது', 'இது', 'பதில்', 'ఇది', 'అది', 'జవాబు'].map(fold),
);

/** True or false from a short reply ("it is true", "wrong", "सही", "ತಪ್ಪು", "சரி", "ఒప్పు"). Null when unclear. */
export function matchTrueFalse(raw: string): boolean | null {
  const ws = speechWords(raw).filter((w) => !TF_FILLERS.has(w));
  if (!ws.length || ws.length > 3) return null;
  let t = 0;
  let f = 0;
  let neg = false;
  for (const w of ws) {
    if (TRUE_WORDS.has(w)) t++;
    else if (FALSE_WORDS.has(w)) f++;
    else if (NEGATIONS.has(w)) neg = true;
    else return null;
  }
  if (t && !f) return !neg;
  if (f && !t) return neg;
  return null;
}

// ---------------------------------------------------------------------------
// Choice by value: the student says the option itself ("photosynthesis", "Black soil", "minus 5").

const NUMBER_VALUES: Record<string, string> = {
  zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10',
  eleven: '11', twelve: '12', thirteen: '13', fourteen: '14', fifteen: '15', sixteen: '16', seventeen: '17', eighteen: '18', nineteen: '19', twenty: '20',
};

/** Words that say a number is a position, not a value: "option 2", "number 2", "ऑप्शन 2". */
const POSITION_WORDS = new Set(['option', 'options', 'choice', 'letter', 'number', 'ऑप्शन', 'आप्शन', 'विकल्प', 'नंबर', 'ಆಪ್ಷನ್', 'ಆಯ್ಕೆ', 'ನಂಬರ್', 'ஆப்ஷன்', 'ஆப்சன்', 'விருப்பம்', 'நம்பர்', 'ఆప్షన్', 'ఎంపిక', 'నంబర్'].map(fold));

/** Words that end a choice and move on ("option B, next"). They carry no choice. */
const MOVE_ON = new Set(['next', 'submit', 'done', 'question', 'please', 'and', 'go', 'नेक्स्ट', 'अगला', 'सबमिट', 'ನೆಕ್ಸ್ಟ್', 'ಸಬ್ಮಿಟ್', 'நெக்ஸ்ட்', 'சப்மிட்', 'నెక్స్ట్', 'సబ్మిట్'].map(fold));

/** Words to compare: numbers as digits, so "seven" and "7" are the same. */
const valueWords = (raw: string) =>
  speechWords(raw.replace(/\$/g, ' ')).map((w) => {
    const n = NUMBER_VALUES[w] ?? parseIndicNumber(w);
    return n === undefined ? w : String(n);
  });

const containsRun = (hay: string[], needle: string[]) => {
  for (let i = 0; i + needle.length <= hay.length; i++) if (needle.every((w, j) => hay[i + j] === w)) return true;
  return false;
};

/**
 * Index of the option whose value the student said, or null. Pure; tested.
 * - The utterance is the option, or holds it with at most 3 extra words ("I think it is Black soil").
 * - Or every word said is in one option only ("Bose" for "Subhas Chandra Bose"; "black" for "Black soil").
 * Two options that match equally give null, never a guess.
 */
export function matchOptionValue(raw: string, options: string[], spoken?: (string | undefined)[]): number | null {
  const keep = (w: string) => !FILLERS.has(w) && !MOVE_ON.has(w);
  const said = valueWords(raw).filter(keep);
  if (!said.length) return null;
  // The same words are dropped from the options, so "Both A and B" and "None of the above" match as said.
  const opts = options.map((o, i) => valueWords(spoken?.[i] ?? o).filter(keep));
  const score = (o: string[]) => {
    if (!o.length) return 0;
    if (said.join(' ') === o.join(' ')) return 3;
    if (containsRun(said, o) && said.length <= o.length + 3) return 2;
    return 0;
  };
  const scores: number[] = opts.map(score);
  const best = Math.max(...scores);
  if (best > 0) return scores.filter((x) => x === best).length === 1 ? scores.indexOf(best) : null;
  // Part of one option. Each word said must be in that option and in no other option.
  const owners = said.map((w) => opts.flatMap((o, i) => (o.includes(w) ? [i] : [])));
  if (owners.some((ow) => ow.length !== 1)) return null;
  const i = owners[0][0];
  return owners.every((ow) => ow[0] === i) ? i : null;
}

export type Choice = { index: number } | { ambiguous: true } | null;

/**
 * The option the student chose: by letter or number ("option B", "2", "बी") or by value ("photosynthesis").
 * When the two readings point to different options ("1" when an option is the number 1), the answer is
 * `ambiguous`, so the app asks for the letter. Pure; tested.
 */
export function matchChoice(raw: string, options: string[], spoken?: (string | undefined)[]): Choice {
  const words = speechWords(raw).filter((w) => !MOVE_ON.has(w));
  const byLetter = matchOption(words.join(' '), options.length);
  const byValue = matchOptionValue(raw, options, spoken);
  if (byLetter !== null && byValue !== null && byLetter !== byValue) {
    // A letter ("B") or a number after a position word ("option 1") names a position. A bare number does not.
    const core = words.filter((w) => !FILLERS.has(w));
    const letter = core.length === 1 && LETTERS.has(core[0]);
    const position = words.some((w) => POSITION_WORDS.has(w));
    return letter || position ? { index: byLetter } : { ambiguous: true };
  }
  const i = byLetter ?? byValue;
  return i === null ? null : { index: i };
}
