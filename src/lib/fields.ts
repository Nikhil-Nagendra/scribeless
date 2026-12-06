// Clean spoken answers for the candidate form (not for exam answers).
// Exam answers are never changed. These rules apply only to the name and the candidate number.

import { asciiDigits, fold, INDIC_DIGIT_WORDS, speechWords } from './indic';

const DIGITS: Record<string, string> = {
  zero: '0', oh: '0', o: '0', nought: '0', one: '1', two: '2', to: '2', too: '2', three: '3', four: '4', for: '4',
  five: '5', six: '6', seven: '7', eight: '8', ate: '8', nine: '9',
  ...INDIC_DIGIT_WORDS,
};

const REPEATS: Record<string, string> = Object.fromEntries(
  [
    ['double', 'double'], ['triple', 'triple'], ['डबल', 'double'], ['ट्रिपल', 'triple'], ['ಡಬಲ್', 'double'], ['ಟ್ರಿಪಲ್', 'triple'],
    ['டபுள்', 'double'], ['ட்ரிபிள்', 'triple'], ['డబుల్', 'double'], ['ట్రిపుల్', 'triple'],
  ].map(([k, v]) => [fold(k), v]),
);

/** "My name is Asha Rao." -> "Asha Rao". Also "mera naam X hai", "मेरा नाम X है", "ನನ್ನ ಹೆಸರು X", "என் பெயர் X", "నా పేరు X". */
export function cleanName(raw: string): string {
  return raw
    .trim()
    .replace(/^(hi|hello|namaste|namaskar|नमस्ते|नमस्कार|ನಮಸ್ಕಾರ|வணக்கம்|నమస్కారం|నమస్తే)[,.।]?\s+/iu, '')
    .replace(/^(my name is|my name's|i am|i'm|this is|it is|it's|name)\s*[:,]?\s+/i, '')
    .replace(/^(mera|meraa) (naam|nam)( hai)?\s+/i, '')
    .replace(/^(main|mai|mein) (.+?) (hoon|hun|hu|hoo)[.!।]?$/i, '$2')
    .replace(/^मैं (.+?) (हूँ|हूं|हु|हू)[.!।]?$/u, '$1')
    .replace(/^(मेरा नाम|ನನ್ನ ಹೆಸರು|ನನ್ನ ಹೆಸರ್|என் பெயர்|என்னுடைய பெயர்|என் பேரு|என் பேர்|నా పేరు)( है)?\s*[:,]?\s+/u, '')
    .replace(/[.,!?;:।]+$/g, '')
    .replace(/\s+(hai|है|ಆಗಿದೆ|ಅಂತ|ஆகும்|அண்ணா|అండి)$/iu, '')
    .replace(/[.,!?;:।]+$/g, '')
    .trim()
    .slice(0, 80);
}

// Letter names, for a spelled name. English, and English letters said in Hindi, Kannada, Tamil and Telugu.
const LETTER_NAMES: Record<string, string> = {};
const addLetters = (pairs: string) => {
  for (const pair of pairs.trim().split(/\s+/)) {
    const [names, letter] = pair.split('=');
    for (const n of names.split('/')) LETTER_NAMES[fold(n)] = letter;
  }
};
addLetters(`
  ay/eh/ae/ei=a bee/be/bi=b see/sea/cee/si=c dee/di=d ee=e ef/eff=f gee/jee/ji=g aitch/aych/etch/ech=h eye/ai=i jay/jey/je=j
  kay/kei/ke=k el/ell=l em=m en=n oh=o pee/pea/pe=p queue/cue/kyu/que=q are/ar/aar=r es/ess=s tee/tea/ti=t you/yu/yoo=u
  vee/vi=v ex/eks=x why/wai/vai=y zed/zee/zad/jed=z
  ए/ऐ=a बी=b सी=c डी=d ई=e एफ=f जी=g एच=h आई=i जे=j के=k एल=l एम=m एन=n ओ=o पी=p क्यू=q आर=r एस=s टी=t यू=u वी=v
  डब्ल्यू/डबल्यू/डबलू=w एक्स=x वाई=y जेड/जैड=z
  ಎ/ಏ=a ಬಿ/ಬೀ=b ಸಿ/ಸೀ=c ಡಿ/ಡೀ=d ಇ/ಈ=e ಎಫ್=f ಜಿ/ಜೀ=g ಎಚ್/ಹೆಚ್=h ಐ=i ಜೆ/ಜೇ=j ಕೆ/ಕೇ=k ಎಲ್=l ಎಮ್/ಎಂ=m ಎನ್=n ಓ=o ಪಿ/ಪೀ=p ಕ್ಯೂ=q
  ಆರ್=r ಎಸ್=s ಟಿ/ಟೀ=t ಯು/ಯೂ=u ವಿ/ವೀ=v ಡಬ್ಲ್ಯೂ/ಡಬ್ಲ್ಯು=w ಎಕ್ಸ್=x ವೈ=y ಜೆಡ್/ಝೆಡ್=z
  ஏ=a பி=b சி/ஸி=c டி=d ஈ/இ=e எஃப்/எப்=f ஜி=g எச்/ஹெச்=h ஐ=i ஜே=j கே=k எல்=l எம்=m என்=n ஓ=o பீ=p க்யூ=q ஆர்=r
  எஸ்=s டீ=t யூ=u வி=v டபிள்யூ=w எக்ஸ்=x வை=y ஜெட்/இசட்=z
  ఎ/ఏ=a బి/బీ=b సి/సీ=c డి/డీ=d ఇ/ఈ=e ఎఫ్=f జి/జీ=g హెచ్/ఎచ్=h ఐ=i జె/జే=j కె/కే=k ఎల్=l ఎం/ఎమ్=m ఎన్=n ఓ=o పి/పీ=p క్యూ=q
  ఆర్=r ఎస్=s టి/టీ=t యు/యూ=u వి/వీ=v డబ్ల్యూ/డబ్ల్యు=w ఎక్స్=x వై=y జెడ్=z
`);
const SPELL_SKIP = new Set(['capital', 'small', 'letter', 'caps', 'big', 'kapital', 'कैपिटल', 'स्मॉल', 'ಕ್ಯಾಪಿಟಲ್', 'கேப்பிட்டல்', 'క్యాపిటల్'].map(fold));
const SPACE_WORDS = new Set(['space', 'स्पेस', 'ಸ್ಪೇಸ್', 'ஸ்பேஸ்', 'స్పేస్'].map(fold));

/** One spoken token as a letter, or undefined. */
function letterOf(w: string): string | undefined {
  if (/^[a-z]$/.test(w)) return w;
  return LETTER_NAMES[w];
}

/** Read a run of tokens as letters. Returns the words, or null when a token is not a letter. */
function readLetters(ws: string[]): string[] | null {
  const words: string[] = [''];
  for (let i = 0; i < ws.length; i++) {
    const w = ws[i];
    if (SPELL_SKIP.has(w)) continue;
    if (SPACE_WORDS.has(w)) {
      if (words[words.length - 1]) words.push('');
      continue;
    }
    if (w === 'double' || w === 'डबल') {
      const next = ws[i + 1];
      if (next === 'you' || next === 'u' || next === 'यू') {
        words[words.length - 1] += 'w';
        i++;
        continue;
      }
      const l = next ? letterOf(next) : undefined;
      if (!l) return null;
      words[words.length - 1] += l + l;
      i++;
      continue;
    }
    const l = letterOf(w);
    if (!l) return null;
    words[words.length - 1] += l;
  }
  return words.filter(Boolean);
}

const titleCase = (w: string) => w.charAt(0).toUpperCase() + w.slice(1);

/**
 * A spelled-out name as a name: "S A G A R", "s-a-g-a-r", "es ay gee ay are", "capital S a g a r" -> "Sagar".
 * Say "space" between two names. Null when the reply does not look spelled.
 */
export function spelledName(raw: string): string | null {
  const ws = speechWords(raw.replace(/[-_.]/g, ' '));
  if (ws.length < 2) return null;
  let words = readLetters(ws);
  // "My name is S A G A R": use the spelled run at the end.
  if (!words) {
    for (let start = 1; start <= ws.length - 3 && !words; start++) words = readLetters(ws.slice(start));
  }
  if (!words || !words.length || words.join('').length < 2) return null;
  return words.map(titleCase).join(' ');
}

/** "My number is one two three, four A." -> "1234A". Letters become capitals. Also native digits and "ek do teen". */
export function cleanCandidate(raw: string): string {
  const t = asciiDigits(fold(raw))
    .replace(/^(my )?(candidate )?(number|id|roll number)( is)?\s*[:,]?\s*/i, '')
    .replace(/^(mera |meraa )?(roll )?(number|nambar|nambar)( hai)?\s*[:,]?\s*/i, '')
    .replace(/[.,!?;:।॥]+/g, ' ')
    .replace(/\s+(hai|है)\s*$/i, '');
  const out: string[] = [];
  for (const w of t.split(/[\s-]+/).filter(Boolean)) {
    const rep = REPEATS[w];
    if (rep) {
      out.push(rep);
      continue;
    }
    const prev = out[out.length - 1];
    const d = DIGITS[w] ?? (/^[a-z0-9]+$/.test(w) ? w.toUpperCase() : '');
    if (prev === 'double' || prev === 'triple') {
      out.pop();
      out.push(d.repeat(prev === 'double' ? 2 : 3));
    } else out.push(d);
  }
  return out.join('').replace(/^(DOUBLE|TRIPLE)$/, '').slice(0, 40);
}

/**
 * Strict spelled name. Accepts only letters said one by one, or capital-letter words.
 * "S A G A R", "es ay gee ay are", "SAGAR", "RAVI KUMAR" -> Title Case. "Sagar" -> null.
 */
export function spellName(raw: string): string | null {
  const spelled = spelledName(raw);
  if (spelled) return spelled;
  // Whisper often joins spelled letters into one capitals word.
  const tokens = raw
    .trim()
    .split(/\s+/)
    .map((x) => x.replace(/^[.,!?;:।'"]+|[.,!?;:।'"]+$/g, ''));
  if (!tokens.length || !tokens.every((x) => /^[A-Z]{2,}$/.test(x))) return null;
  return tokens.map((x) => titleCase(x.toLowerCase())).join(' ');
}

const CANDIDATE_LEADS = [
  ['my', 'candidate', 'roll', 'number', 'is'], ['my', 'roll', 'number', 'is'], ['my', 'roll', 'number'], ['roll', 'number', 'is'],
  ['roll', 'number'], ['number', 'is'], ['mera', 'roll', 'number'], ['meraa', 'roll', 'number'], ['मेरा', 'रोल', 'नंबर'],
  ['मेरा', 'रोल', 'नम्बर'], ['रोल', 'नंबर'],
].map((l) => l.map(fold));
const CANDIDATE_TRAILS = ['hai', 'है'].map(fold);

/** One spoken token as one character (digit or letter), or undefined. */
function charOf(w: string): string | undefined {
  if (/^\d$/.test(w)) return w;
  const d = DIGITS[w];
  if (d !== undefined) return d;
  const l = letterOf(w);
  return l ? l.toUpperCase() : undefined;
}

/**
 * Strict roll number. Every token must be a digit, a digit word, a letter, a letter name, or double/triple.
 * "one two three A" -> "123A". Any other word -> null.
 */
export function spellCandidate(raw: string): string | null {
  let ws = speechWords(raw);
  for (let again = true; again; ) {
    again = false;
    for (const lead of CANDIDATE_LEADS) {
      if (ws.length >= lead.length && lead.every((x, i) => ws[i] === x)) {
        ws = ws.slice(lead.length);
        again = true;
        break;
      }
    }
  }
  if (ws.length && CANDIDATE_TRAILS.includes(ws[ws.length - 1])) ws = ws.slice(0, -1);
  let out = '';
  for (let i = 0; i < ws.length; i++) {
    const w = ws[i];
    const rep = REPEATS[w];
    if (rep) {
      const c = ws[i + 1] ? charOf(ws[i + 1]) : undefined;
      if (!c) return null;
      out += c.repeat(rep === 'double' ? 2 : 3);
      i++;
    } else if (/^\d+$/.test(w)) out += w;
    // Whisper often joins spoken characters into one token: "AB123", "2024CS015".
    else if (/^[a-z0-9]+$/.test(w) && /\d/.test(w)) out += w.toUpperCase();
    else {
      const c = charOf(w);
      if (!c) return null;
      out += c;
    }
  }
  return out ? out.slice(0, 40) : null;
}
