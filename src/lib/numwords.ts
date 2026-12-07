// Numbers as words in Hindi, Kannada, Tamil and Telugu, for the voice.
// Without this, a digit in a Hindi sentence ("प्रश्न 2 / 7") is read by the English voice.
// Indian grouping: hundred, thousand, lakh, crore. Pure; tested.

import type { Lang } from './i18n';

type Indic = Exclude<Lang, 'en'>;

// Hindi 0–99 are irregular, so they are one table.
const HI_0_99 = (
  'शून्य एक दो तीन चार पाँच छह सात आठ नौ ' +
  'दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस ' +
  'बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस ' +
  'तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस ' +
  'चालीस इकतालीस बयालीस तैंतालीस चवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास ' +
  'पचास इक्यावन बावन तिरेपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ ' +
  'साठ इकसठ बासठ तिरेसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर ' +
  'सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी ' +
  'अस्सी इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी ' +
  'नब्बे इक्यानबे बानबे तिरानबे चौरानबे पचानबे छियानबे सत्तानबे अट्ठानबे निन्यानबे'
).split(' ');

const KN_0_19 = 'ಸೊನ್ನೆ ಒಂದು ಎರಡು ಮೂರು ನಾಲ್ಕು ಐದು ಆರು ಏಳು ಎಂಟು ಒಂಬತ್ತು ಹತ್ತು ಹನ್ನೊಂದು ಹನ್ನೆರಡು ಹದಿಮೂರು ಹದಿನಾಲ್ಕು ಹದಿನೈದು ಹದಿನಾರು ಹದಿನೇಳು ಹದಿನೆಂಟು ಹತ್ತೊಂಬತ್ತು'.split(' ');
const KN_TENS = ['', '', 'ಇಪ್ಪತ್ತು', 'ಮೂವತ್ತು', 'ನಲವತ್ತು', 'ಐವತ್ತು', 'ಅರವತ್ತು', 'ಎಪ್ಪತ್ತು', 'ಎಂಬತ್ತು', 'ತೊಂಬತ್ತು'];
const KN_HUNDREDS = ['', 'ನೂರು', 'ಇನ್ನೂರು', 'ಮುನ್ನೂರು', 'ನಾನ್ನೂರು', 'ಐನೂರು', 'ಆರುನೂರು', 'ಏಳುನೂರು', 'ಎಂಟುನೂರು', 'ಒಂಬೈನೂರು'];
const KN_VOWEL_SIGN: Record<string, string> = { 'ಒ': 'ೊ', 'ಎ': 'ೆ', 'ಐ': 'ೈ', 'ಆ': 'ಾ', 'ಏ': 'ೇ' };

const TA_0_19 = 'பூஜ்ஜியம் ஒன்று இரண்டு மூன்று நான்கு ஐந்து ஆறு ஏழு எட்டு ஒன்பது பத்து பதினொன்று பன்னிரண்டு பதின்மூன்று பதினான்கு பதினைந்து பதினாறு பதினேழு பதினெட்டு பத்தொன்பது'.split(' ');
const TA_TENS = ['', '', 'இருபது', 'முப்பது', 'நாற்பது', 'ஐம்பது', 'அறுபது', 'எழுபது', 'எண்பது', 'தொண்ணூறு'];
const TA_HUNDREDS = ['', 'நூறு', 'இருநூறு', 'முந்நூறு', 'நானூறு', 'ஐநூறு', 'அறுநூறு', 'எழுநூறு', 'எண்ணூறு', 'தொள்ளாயிரம்'];
const TA_THOUSANDS = ['', 'ஆயிரம்', 'இரண்டாயிரம்', 'மூவாயிரம்', 'நான்காயிரம்', 'ஐயாயிரம்', 'ஆறாயிரம்', 'ஏழாயிரம்', 'எட்டாயிரம்', 'ஒன்பதாயிரம்', 'பத்தாயிரம்'];
const TA_VOWEL_SIGN: Record<string, string> = { 'ஒ': 'ொ', 'இ': 'ி', 'ஐ': 'ை', 'ஆ': 'ா', 'ஏ': 'ே', 'எ': 'ெ' };

const TE_0_19 = 'సున్నా ఒకటి రెండు మూడు నాలుగు ఐదు ఆరు ఏడు ఎనిమిది తొమ్మిది పది పదకొండు పన్నెండు పదమూడు పద్నాలుగు పదిహేను పదహారు పదిహేడు పద్దెనిమిది పందొమ్మిది'.split(' ');
const TE_VOWEL_SIGN: Record<string, string> = { 'ఒ': 'ొ', 'ఎ': 'ె', 'ఐ': 'ై', 'ఆ': 'ా', 'ఏ': 'ే', 'ఇ': 'ి' };
const TE_TENS = ['', '', 'ఇరవై', 'ముప్పై', 'నలభై', 'యాభై', 'అరవై', 'డెబ్బై', 'ఎనభై', 'తొంభై'];

/** 0–99. */
function below100(n: number, lang: Indic): string {
  if (lang === 'hi') return HI_0_99[n];
  if (lang === 'kn') {
    if (n < 20) return KN_0_19[n];
    const t = KN_TENS[Math.floor(n / 10)];
    const u = n % 10;
    if (!u) return t;
    // ಇಪ್ಪತ್ತು + ಒಂದು = ಇಪ್ಪತ್ತೊಂದು; ಇಪ್ಪತ್ತು + ಮೂರು = ಇಪ್ಪತ್ತಮೂರು.
    const stem = t.slice(0, -1);
    const unit = KN_0_19[u];
    const sign = KN_VOWEL_SIGN[unit[0]];
    return sign ? stem + sign + unit.slice(1) : stem + unit;
  }
  if (lang === 'ta') {
    if (n < 20) return TA_0_19[n];
    const t = TA_TENS[Math.floor(n / 10)];
    const u = n % 10;
    if (!u) return t;
    // இருபது + ஒன்று = இருபத்தொன்று; இருபது + மூன்று = இருபத்துமூன்று; தொண்ணூறு → தொண்ணூற்றொன்று.
    // The last letter is த or ற with ு. Doubled: இருபத்த-, தொண்ணூற்ற-.
    const c = t.at(-2)!;
    const doubled = `${t.slice(0, -2)}${c}்${c}`;
    const unit = TA_0_19[u];
    const sign = TA_VOWEL_SIGN[unit[0]];
    return sign ? doubled + sign + unit.slice(1) : `${doubled}ு${unit}`;
  }
  if (n < 20) return TE_0_19[n];
  const t = TE_TENS[Math.floor(n / 10)];
  return n % 10 ? `${t} ${TE_0_19[n % 10]}` : t;
}

/** 0–999. */
function below1000(n: number, lang: Indic): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  if (!h) return below100(r, lang);
  const rest = r ? below100(r, lang) : '';
  if (lang === 'hi') return [`${HI_0_99[h]} सौ`, rest].filter(Boolean).join(' ');
  if (lang === 'kn') {
    const w = KN_HUNDREDS[h];
    // ನೂರು → ನೂರ ಐದು (105).
    return r ? `${w.slice(0, -1)} ${rest}` : w;
  }
  if (lang === 'ta') {
    const w = TA_HUNDREDS[h];
    // நூறு → நூற்று ஒன்று; தொள்ளாயிரம் → தொள்ளாயிரத்து ஒன்று.
    if (!r) return w;
    const joined = w.endsWith('ம்') ? `${w.slice(0, -2)}த்து` : `${w.slice(0, -2)}ற்று`;
    return `${joined} ${rest}`;
  }
  // Telugu: వంద, నూట ఒకటి; రెండు వందలు, రెండు వందల యాభై.
  if (h === 1) return r ? `నూట ${rest}` : 'వంద';
  return r ? `${TE_0_19[h]} వందల ${rest}` : `${TE_0_19[h]} వందలు`;
}

/** One scale word (thousand, lakh, crore) with its count, joined to the rest. */
function scale(count: number, rest: string, lang: Indic, kind: 'k' | 'l' | 'c'): string {
  const c = count < 100 ? below100(count, lang) : below1000(count, lang);
  if (lang === 'hi') return [`${c} ${{ k: 'हज़ार', l: 'लाख', c: 'करोड़' }[kind]}`, rest].filter(Boolean).join(' ');
  if (lang === 'kn') {
    // ಸಾವಿರ → ಸಾವಿರದ ಒಂಬೈನೂರ ನಲವತ್ತೇಳು (1947).
    const word = { k: 'ಸಾವಿರ', l: 'ಲಕ್ಷ', c: 'ಕೋಟಿ' }[kind];
    const head = count === 1 && kind === 'k' ? word : `${c} ${word}`;
    return rest ? `${head}${kind === 'c' ? 'ಯ' : 'ದ'} ${rest}` : head;
  }
  if (lang === 'ta') {
    if (kind === 'k') {
      const head = count <= 10 ? TA_THOUSANDS[count] : `${c} ஆயிரம்`;
      return rest ? `${head.slice(0, -2)}த்து ${rest}` : head;
    }
    const word = kind === 'l' ? 'லட்சம்' : 'கோடி';
    const head = `${c} ${word}`;
    if (!rest) return head;
    return kind === 'l' ? `${head.slice(0, -2)}த்து ${rest}` : `${head}யே ${rest}`;
  }
  // Telugu: వెయ్యి / రెండు వేలు / రెండు వేల ...; లక్ష / రెండు లక్షలు / లక్షల; కోటి / కోట్లు / కోట్ల.
  const one = { k: 'వెయ్యి', l: 'లక్ష', c: 'కోటి' }[kind];
  const many = { k: 'వేలు', l: 'లక్షలు', c: 'కోట్లు' }[kind];
  const join = { k: 'వేల', l: 'లక్షల', c: 'కోట్ల' }[kind];
  const head = count === 1 ? one : `${c} ${rest ? join : many}`;
  return [head, rest].filter(Boolean).join(' ');
}

/** A whole number (0 to 99,99,99,999) as words. Larger numbers are read digit by digit. */
export function numberToWords(n: number, lang: Indic): string {
  if (!Number.isInteger(n) || n < 0) throw new Error(`Not a whole number: ${n}`);
  if (n >= 1e9) return digitByDigit(String(n), lang);
  const crore = Math.floor(n / 1e7);
  const lakh = Math.floor((n % 1e7) / 1e5);
  const thousand = Math.floor((n % 1e5) / 1000);
  const rest = n % 1000;
  let out = rest || n === 0 ? below1000(rest, lang) : '';
  if (thousand) out = scale(thousand, out, lang, 'k');
  if (lakh) out = scale(lakh, out, lang, 'l');
  if (crore) out = scale(crore, out, lang, 'c');
  return out;
}

const POINT: Record<Indic, string> = { hi: 'दशमलव', kn: 'ದಶಮಾಂಶ', ta: 'புள்ளி', te: 'దశాంశం' };
const PERCENT: Record<Indic, string> = { hi: 'प्रतिशत', kn: 'ಪ್ರತಿಶತ', ta: 'சதவீதம்', te: 'శాతం' };

function digitByDigit(s: string, lang: Indic): string {
  return [...s].map((d) => below100(Number(d), lang)).join(' ');
}

/**
 * Write every number in the text as words in the language, so the Indian-language voice reads it.
 * "प्रश्न 2 / 7" → "प्रश्न दो / सात"; "3.5" → "तीन दशमलव पाँच"; "1,00,000" and "10,000" are one number; "50%" → "पचास प्रतिशत".
 * English text is returned as it is.
 */
export function spellNumbers(text: string, lang: Lang): string {
  if (lang === 'en') return text;
  // Kannada case endings written apart from the number: "150 ರಿಂದ" is read "ನೂರ ಐವತ್ತರಿಂದ".
  if (lang === 'kn') text = text.replace(/(\d) (ರ(?:ಿಂದ|ವರೆಗೆ|ಷ್ಟು|ಲ್ಲಿ))/g, '$1$2');
  // A number with a case or ordinal ending joined to it: "10ನೇ", "10வது", "10ஆம்", "10వ", "10वीं".
  return text.replace(/(\d{1,3}(?:,\d{2,3})+(?!\d)|\d+(?:\.\d+)?%?)([ऀ-෿]*)/g, (_m, num: string, suffix: string, at: number, all: string) => {
    const pct = num.endsWith('%');
    const body = (pct ? num.slice(0, -1) : num).replace(/,/g, '');
    const [whole, frac] = body.split('.');
    let w = whole.length > 1 && whole.startsWith('0') ? digitByDigit(whole, lang) : numberToWords(Number(whole), lang);
    if (frac) w += ` ${POINT[lang]} ${digitByDigit(frac, lang)}`;
    if (pct) w += ` ${PERCENT[lang]}`;
    if (suffix && !frac && !pct) w = joinSuffix(w, suffix, lang);
    else if (suffix) w += ` ${suffix}`;
    // Telugu before a noun: "200 పదాలు" is "రెండు వందల పదాలు", not "రెండు వందలు పదాలు".
    else if (lang === 'te' && /^ ?[ఀ-౿]/.test(all.slice(at + num.length))) w = w.replace(/(వంద|వే|లక్ష|కోట్)లు$/, '$1ల');
    // Keep words apart from letters next to them: "2x" → "दो x".
    return ` ${w} `;
  }).replace(/ {2,}/g, ' ').replace(/^ | $/g, '').replace(/ ([.,!?;:।])/g, '$1');
}

/** ಹತ್ತು + ನೇ = ಹತ್ತನೇ; பத்து + ஆம் = பத்தாம்; పది + వ = పదవ; दस + वीं = दसवीं. */
function joinSuffix(word: string, suffix: string, lang: Indic): string {
  if (lang === 'hi') return word + suffix;
  const signs = lang === 'kn' ? KN_VOWEL_SIGN : lang === 'ta' ? TA_VOWEL_SIGN : TE_VOWEL_SIGN;
  // Drop the last short vowel sign (ು, ి, ு) before the ending.
  const stem = /[ುిుு]$/.test(word) ? word.slice(0, -1) : word;
  const sign = signs[suffix[0]];
  if (sign) return stem + sign + suffix.slice(1);
  return stem === word && lang === 'ta' ? `${word} ${suffix}` : stem + suffix;
}
