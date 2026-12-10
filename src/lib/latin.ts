// Latin letters and names inside Hindi, Kannada, Tamil and Telugu speech.
// The Indian-language voice cannot read Latin script, so without this the English voice
// would speak option letters, roll number letters and the student's name.
// Pure functions, no browser APIs.

import type { Lang } from './i18n';

type Indic = Exclude<Lang, 'en'>;

/** How each language says the English letters (A → ए / ಎ / ஏ / ఎ). */
const LETTERS: Record<Indic, string> = {
  hi: 'ए बी सी डी ई एफ जी एच आई जे के एल एम एन ओ पी क्यू आर एस टी यू वी डब्ल्यू एक्स वाई जेड',
  kn: 'ಎ ಬಿ ಸಿ ಡಿ ಇ ಎಫ್ ಜಿ ಎಚ್ ಐ ಜೆ ಕೆ ಎಲ್ ಎಮ್ ಎನ್ ಓ ಪಿ ಕ್ಯೂ ಆರ್ ಎಸ್ ಟಿ ಯು ವಿ ಡಬ್ಲ್ಯೂ ಎಕ್ಸ್ ವೈ ಜೆಡ್',
  ta: 'ஏ பி சி டி ஈ எஃப் ஜி எச் ஐ ஜே கே எல் எம் என் ஓ பீ க்யூ ஆர் எஸ் டீ யூ வி டபிள்யூ எக்ஸ் வை ஜெட்',
  te: 'ఎ బి సి డి ఇ ఎఫ్ జి హెచ్ ఐ జె కె ఎల్ ఎం ఎన్ ఓ పి క్యూ ఆర్ ఎస్ టి యు వి డబ్ల్యూ ఎక్స్ వై జెడ్',
};
const LETTER_WORDS = Object.fromEntries(Object.entries(LETTERS).map(([l, s]) => [l, s.split(' ')])) as Record<Indic, string[]>;

/** The local name of one English letter. */
function letterName(ch: string, lang: Lang): string {
  if (lang === 'en') return ch;
  const i = ch.toLowerCase().charCodeAt(0) - 97;
  return LETTER_WORDS[lang][i] ?? ch;
}

// Offsets of the letters in the Devanagari block. Kannada, Telugu and Tamil use the same layout.
const BLOCK: Record<Indic, number> = { hi: 0x0900, kn: 0x0c80, te: 0x0c00, ta: 0x0b80 };
const CONS: [string, number][] = [
  ['ksh', 0x15], ['chh', 0x1b], ['kh', 0x16], ['gh', 0x18], ['ch', 0x1a], ['jh', 0x1d], ['th', 0x24], ['dh', 0x27],
  ['ph', 0x2b], ['bh', 0x2d], ['sh', 0x36], ['ck', 0x15],
  ['k', 0x15], ['g', 0x17], ['j', 0x1c], ['t', 0x1f], ['d', 0x21], ['n', 0x28], ['p', 0x2a], ['b', 0x2c], ['m', 0x2e],
  ['y', 0x2f], ['r', 0x30], ['l', 0x32], ['v', 0x35], ['w', 0x35], ['s', 0x38], ['h', 0x39], ['f', 0x2b], ['z', 0x1c],
  ['q', 0x15], ['x', 0x15],
];
// [spelling, independent vowel, vowel sign (0 = none, the inherent "a")]
const VOWELS: [string, number, number][] = [
  ['aa', 0x06, 0x3e], ['ee', 0x08, 0x40], ['ii', 0x08, 0x40], ['oo', 0x0a, 0x42], ['uu', 0x0a, 0x42],
  ['ai', 0x10, 0x48], ['au', 0x14, 0x4c], ['ou', 0x14, 0x4c],
  ['a', 0x05, 0], ['i', 0x07, 0x3f], ['u', 0x09, 0x41], ['e', 0x0f, 0x47], ['o', 0x13, 0x4b],
];
// Tamil has no letters for voiced and aspirated sounds. Use the nearest letter.
const TAMIL_NEAREST: Record<number, number> = {
  0x16: 0x15, 0x17: 0x15, 0x18: 0x15, 0x1b: 0x1a, 0x1d: 0x1c, 0x20: 0x1f, 0x21: 0x1f, 0x22: 0x1f,
  0x25: 0x24, 0x26: 0x24, 0x27: 0x24, 0x2b: 0x2a, 0x2c: 0x2a, 0x2d: 0x2a,
};
const VIRAMA = 0x4d;

/** Write one Latin word in the script of the language, by sound: "Asha" → "ಅಶ", "Pranava" → "ಪ್ರನವ". */
export function transliterateWord(word: string, lang: Indic): string {
  const base = BLOCK[lang];
  const ch = (off: number) => String.fromCodePoint(base + (lang === 'ta' ? (TAMIL_NEAREST[off] ?? off) : off));
  // "Rao" is said "Raav"; a vowel after a vowel otherwise gets a glide ("Leo" → "Leyo").
  const w = word.toLowerCase().replace(/ao$/, 'aav').replace(/([aeiou])([aeiou])(?![aeiou])/g, (m, x: string, y: string) => (VOWELS.some(([s]) => s === m) ? m : x + (/[iea]/.test(x) ? 'y' : 'v') + y));
  let out = '';
  let open = false; // The last letter is a consonant still waiting for its vowel.
  for (let i = 0; i < w.length; ) {
    // "y" after a consonant and before no vowel is a vowel: "Lucy", "Shelly".
    const yVowel = w[i] === 'y' && open && !VOWELS.some(([s]) => w.startsWith(s, i + 1));
    const v = yVowel ? (['y', 0x08, 0x40] as [string, number, number]) : VOWELS.find(([s]) => w.startsWith(s, i));
    if (v) {
      if (open) out += v[2] ? ch(v[2]) : '';
      else out += ch(v[1]);
      open = false;
      i += v[0].length;
      continue;
    }
    let c = CONS.find(([s]) => w.startsWith(s, i));
    // "c" sounds like "s" before e, i and y ("Lucy"), and like "k" otherwise ("Carol").
    if (!c && w[i] === 'c') c = /[eiy]/.test(w[i + 1] ?? '') ? ['c', 0x38] : ['c', 0x15];
    if (!c) {
      i++;
      continue;
    }
    if (open) out += ch(VIRAMA);
    // "x" and "ksh" are two sounds each: k + s, k + ṣ.
    const seq = c[0] === 'x' ? [0x15, 0x38] : c[0] === 'ksh' ? [0x15, 0x37] : [c[1]];
    out += seq.map(ch).join(ch(VIRAMA));
    open = true;
    i += c[0].length;
  }
  // A word that ends in a consonant. Hindi leaves the last "a" silent anyway; the others need the virama.
  if (open && lang !== 'hi') out += ch(VIRAMA);
  return out;
}

/**
 * All Latin text in Indian-language speech, made speakable by the Indian-language voice, so no English voice speaks:
 * single letters and short capitals ("A", "DNA") by their letter names, other words written by sound ("Asha" → "ಅಶ").
 */
export function localizeLatin(text: string, lang: Lang): string {
  if (lang === 'en') return text;
  return text.replace(/(?<![\p{L}\p{M}])[A-Za-z]+(?![\p{L}\p{M}])/gu, (w) => {
    if (w.length === 1 || (w.length <= 5 && w === w.toUpperCase())) return [...w].map((c) => letterName(c, lang)).join(' ');
    return transliterateWord(w, lang);
  });
}
