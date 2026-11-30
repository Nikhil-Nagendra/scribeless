// Shared text helpers for Indian scripts. Pure functions, no browser APIs.
// Used by commands, options, fields and i18n.

const DIGIT_BASES = [0x0966, 0x0ce6, 0x0be6, 0x0c66]; // Devanagari, Kannada, Tamil, Telugu zero

/** Change Devanagari, Kannada, Tamil and Telugu digits to 0-9. */
export function asciiDigits(s: string): string {
  return s.replace(/[०-९೦-೯௦-௯౦-౯]/g, (ch) => {
    const c = ch.codePointAt(0) ?? 0;
    for (const b of DIGIT_BASES) if (c >= b && c <= b + 9) return String(c - b);
    return ch;
  });
}

/**
 * Fold text for matching: NFC, lower case, ASCII digits,
 * chandrabindu -> anusvara (हाँ = हां), no nukta (ज़ = ज), no zero-width joiners.
 */
export function fold(s: string): string {
  return asciiDigits(s.normalize('NFC').toLowerCase())
    .replace(/ँ/g, 'ं')
    .replace(/़/g, '')
    .replace(/[​-‍⁠﻿]/g, '');
}

/** Fold, then change all punctuation (also "।" and "॥") to spaces. Letters of all scripts stay. */
export function normalizeSpeech(raw: string): string {
  return fold(raw)
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Words of a normalized utterance. */
export function speechWords(raw: string): string[] {
  const t = normalizeSpeech(raw);
  return t ? t.split(' ') : [];
}

/** True when the word has no Latin letters (so it is in an Indian script). */
export const isIndicWord = (w: string) => /[ऀ-෿]/.test(w);

// Number words 0-20. Native script and common romanized forms.
const NUMBER_TABLE: [number, string[]][] = [
  [0, ['शून्य', 'सिफर', 'shunya', 'shoonya', 'sunya', 'sifar', 'ಸೊನ್ನೆ', 'ಶೂನ್ಯ', 'sonne', 'பூஜ்யம்', 'பூஜ்ஜியம்', 'சைபர்', 'பூஜ்ஜியம', 'poojyam', 'pujyam', 'saibar', 'సున్నా', 'sunna']],
  [1, ['एक', 'ek', 'ಒಂದು', 'ondu', 'ஒன்று', 'ஒன்னு', 'onnu', 'ondru', 'onru', 'ఒకటి', 'okati', 'okkati']],
  [2, ['दो', 'do', 'ಎರಡು', 'eradu', 'இரண்டு', 'ரெண்டு', 'irandu', 'rendu', 'రెండు']],
  [3, ['तीन', 'teen', 'ಮೂರು', 'mooru', 'muru', 'மூன்று', 'மூணு', 'moonu', 'moondru', 'munu', 'మూడు', 'moodu', 'mudu']],
  [4, ['चार', 'char', 'chaar', 'ನಾಲ್ಕು', 'naalku', 'nalku', 'நான்கு', 'நாலு', 'naalu', 'nalu', 'naangu', 'నాలుగు', 'naalugu', 'nalugu']],
  [5, ['पांच', 'paanch', 'panch', 'ಐದು', 'aidu', 'aydu', 'ஐந்து', 'அஞ்சு', 'anju', 'ainthu', 'aindhu', 'ఐదు', 'అయిదు', 'ayidu']],
  [6, ['छह', 'छः', 'छे', 'छै', 'chhe', 'chhah', 'che', 'chah', 'chhai', 'ಆರು', 'aaru', 'ஆறு', 'ఆరు']],
  [7, ['सात', 'saat', 'ಏಳು', 'elu', 'eelu', 'ஏழு', 'ezhu', 'ఏడు', 'edu', 'yedu']],
  [8, ['आठ', 'aath', 'ಎಂಟು', 'entu', 'yentu', 'எட்டு', 'ettu', 'ఎనిమిది', 'enimidi', 'enmidi']],
  [9, ['नौ', 'nau', 'ಒಂಬತ್ತು', 'ombattu', 'ombatthu', 'ஒன்பது', 'onbathu', 'onbadhu', 'ombodhu', 'తొమ్మిది', 'tommidi', 'thommidi']],
  [10, ['दस', 'das', 'ಹತ್ತು', 'hattu', 'பத்து', 'pathu', 'patthu', 'పది', 'padi']],
  [11, ['ग्यारह', 'gyarah', 'gyaarah', 'ಹನ್ನೊಂದು', 'பதினொன்று', 'பதினொண்ணு', 'పదకొండు']],
  [12, ['बारह', 'barah', 'baarah', 'ಹನ್ನೆರಡು', 'பன்னிரண்டு', 'பன்னெண்டு', 'పన్నెండు']],
  [13, ['तेरह', 'terah', 'ಹದಿಮೂರು', 'பதிமூன்று', 'பதிமூணு', 'పదమూడు']],
  [14, ['चौदह', 'chaudah', 'ಹದಿನಾಲ್ಕು', 'பதினான்கு', 'பதினாலு', 'పద్నాలుగు']],
  [15, ['पंद्रह', 'पन्द्रह', 'pandrah', 'ಹದಿನೈದು', 'பதினைந்து', 'பதினஞ்சு', 'పదిహేను']],
  [16, ['सोलह', 'solah', 'ಹದಿನಾರು', 'பதினாறு', 'పదహారు']],
  [17, ['सत्रह', 'satrah', 'ಹದಿನೇಳು', 'பதினேழு', 'పదిహేడు']],
  [18, ['अठारह', 'atharah', 'athaarah', 'ಹದಿನೆಂಟು', 'பதினெட்டு', 'పద్దెనిమిది']],
  [19, ['उन्नीस', 'unnis', 'unees', 'ಹತ್ತೊಂಬತ್ತು', 'பத்தொன்பது', 'పందొమ్మిది']],
  [20, ['बीस', 'bees', 'ಇಪ್ಪತ್ತು', 'இருபது', 'ఇరవై']],
];

const ORDINAL_TABLE: [number, string[]][] = [
  [1, ['पहला', 'पहले', 'पहली', 'pehla', 'pahla', 'pehle', 'ಮೊದಲ', 'ಮೊದಲನೇ', 'ಮೊದಲನೆಯ', 'முதல்', 'முதலாவது', 'முதலாம்', 'మొదటి', 'మొదటిది']],
  [2, ['दूसरा', 'दूसरे', 'दूसरी', 'doosra', 'dusra', 'doosre']],
  [3, ['तीसरा', 'तीसरे', 'तीसरी', 'teesra', 'tisra', 'teesre']],
  [4, ['चौथा', 'चौथे', 'चौथी', 'chautha']],
  [6, ['छठा', 'छठे', 'छठी', 'chhatha']],
];

const ORDINAL_SUFFIXES = ['वां', 'वें', 'वीं', 'वा', 'ನೇ', 'ನೆಯ', 'ನೆಯದು', 'ாவது', 'வது', 'ஆவது', 'వది', 'వ'].map(fold);

// English number words as Whisper writes them in Indian scripts ("वन टू थ्री"). Students mix English numbers in often.
const ENGLISH_IN_SCRIPT: [number, string[]][] = [
  [0, ['ज़ीरो', 'जीरो', 'ಜೀರೋ', 'ஜீரோ', 'జీరో']],
  [1, ['वन', 'ವನ್', 'ಒನ್', 'வன்', 'ஒன்', 'వన్']],
  [2, ['टू', 'ಟೂ', 'டூ', 'టూ']],
  [3, ['थ्री', 'ತ್ರೀ', 'த்ரீ', 'திரீ', 'త్రీ']],
  [4, ['फोर', 'फ़ोर', 'ಫೋರ್', 'ஃபோர்', 'போர்', 'ఫోర్']],
  [5, ['फाइव', 'फ़ाइव', 'फाइव़', 'ಫೈವ್', 'ஃபைவ்', 'பைவ்', 'ఫైవ్']],
  [6, ['सिक्स', 'ಸಿಕ್ಸ್', 'சிக்ஸ்', 'సిక్స్']],
  [7, ['सेवन', 'ಸೆವೆನ್', 'ಸೆವನ್', 'செவன்', 'సెవెన్']],
  [8, ['एट', 'ऐट', 'एइट', 'ಎಯ್ಟ್', 'ಏಟ್', 'எய்ட்', 'ఎయిట్']],
  [9, ['नाइन', 'ನೈನ್', 'நைன்', 'నైన్']],
];
const INDIC_NUMBERS = new Map<string, number>();
for (const [n, ws] of [...NUMBER_TABLE, ...ENGLISH_IN_SCRIPT]) for (const w of ws) if (!INDIC_NUMBERS.has(fold(w))) INDIC_NUMBERS.set(fold(w), n);
const ORDINALS = new Map<string, number>();
for (const [n, ws] of ORDINAL_TABLE) for (const w of ws) ORDINALS.set(fold(w), n);
// Stems for ordinal forms: ಐದು -> ಐದ (+ನೇ), ஐந்து -> ஐந்த (+ாவது), ఐదు -> ఐద (+వ), पांच (+वां).
const STEMS = new Map<string, number>();
for (const [w, n] of INDIC_NUMBERS) {
  if (!isIndicWord(w)) continue;
  STEMS.set(w, n);
  const cut = w.replace(/\p{M}$/u, '');
  if (cut !== w && !STEMS.has(cut)) STEMS.set(cut, n);
}

/** Indian-language digit words 0-9 (native and romanized), for spoken roll numbers. */
export const INDIC_DIGIT_WORDS: Record<string, string> = Object.fromEntries(
  [...INDIC_NUMBERS].filter(([, n]) => n <= 9).map(([w, n]) => [w, String(n)]),
);

/**
 * Read one word as a number 0-20 in Hindi, Kannada, Tamil or Telugu.
 * Also ordinals ("पांचवां", "ಐದನೇ", "ஐந்தாவது", "ఐదవ", "दूसरा") and a digit with a case ending ("3ಕ್ಕೆ").
 */
export function parseIndicNumber(word: string): number | undefined {
  const w = fold(word);
  const d = /^(\d{1,3})(?:st|nd|rd|th|[\p{L}\p{M}]*)$/u.exec(w);
  if (d) return Number(d[1]);
  const n = INDIC_NUMBERS.get(w) ?? ORDINALS.get(w);
  if (n !== undefined) return n;
  for (const suf of ORDINAL_SUFFIXES) {
    if (w.length > suf.length && w.endsWith(suf)) {
      const s = STEMS.get(w.slice(0, -suf.length));
      if (s !== undefined) return s;
    }
  }
  return undefined;
}
