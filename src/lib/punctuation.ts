// Spoken punctuation. The student says "full stop", "comma" or "new paragraph" (in any of the
// five languages) and the answer gets the mark. Speech-to-text often writes its own mark next to
// the word ("full stop."), so one mark stays.

/** A mark, the phrases that say it, and whether the phrases are English words. */
type Rule = { mark: string; phrases: string[]; english?: boolean };

const RULES: Rule[] = [
  { mark: '.', english: true, phrases: ['full stop', 'fullstop'] },
  { mark: '।', phrases: ['पूर्ण विराम', 'पूर्णविराम', 'फुल स्टॉप', 'फुलस्टॉप'] },
  { mark: '.', phrases: ['ಪೂರ್ಣ ವಿರಾಮ', 'ಪೂರ್ಣವಿರಾಮ', 'ಫುಲ್ ಸ್ಟಾಪ್', 'ಫುಲ್‌ಸ್ಟಾಪ್', 'முற்றுப்புள்ளி', 'முற்று புள்ளி', 'ஃபுல் ஸ்டாப்', 'புல் ஸ்டாப்', 'పూర్ణ విరామం', 'పూర్ణవిరామం', 'ఫుల్ స్టాప్', 'ఫుల్‌స్టాప్'] },
  { mark: ',', english: true, phrases: ['comma'] },
  { mark: ',', phrases: ['अल्प विराम', 'अल्पविराम', 'कॉमा', 'कोमा', 'ಅಲ್ಪ ವಿರಾಮ', 'ಅಲ್ಪವಿರಾಮ', 'ಕಾಮಾ', 'ಕಾಮ್ಮಾ', 'காற்புள்ளி', 'கால் புள்ளி', 'கமா', 'అల్ప విరామం', 'అల్పవిరామం', 'కామా'] },
  { mark: '?', english: true, phrases: ['question mark'] },
  { mark: '?', phrases: ['प्रश्नवाचक चिह्न', 'प्रश्नवाचक चिन्ह', 'प्रश्न चिह्न', 'प्रश्न चिन्ह', 'क्वेश्चन मार्क', 'ಪ್ರಶ್ನಾರ್ಥಕ ಚಿಹ್ನೆ', 'ಪ್ರಶ್ನೆ ಚಿಹ್ನೆ', 'ಕ್ವೆಶ್ಚನ್ ಮಾರ್ಕ್', 'கேள்விக்குறி', 'கேள்வி குறி', 'ప్రశ్నార్థక చిహ్నం', 'ప్రశ్నార్థకం', 'క్వశ్చన్ మార్క్', 'క్వెశ్చన్ మార్క్'] },
  { mark: '!', english: true, phrases: ['exclamation mark', 'exclamation point'] },
  { mark: '!', phrases: ['विस्मयादिबोधक चिह्न', 'विस्मयादिबोधक चिन्ह', 'ಆಶ್ಚರ್ಯ ಚಿಹ್ನೆ', 'ಆಶ್ಚರ್ಯಸೂಚಕ ಚಿಹ್ನೆ', 'வியப்புக்குறி', 'ஆச்சரியக்குறி', 'ఆశ్చర్యార్థకం', 'ఆశ్చర్యార్థక చిహ్నం'] },
  { mark: '\n', english: true, phrases: ['new paragraph', 'new line', 'next line'] },
  { mark: '\n', phrases: ['नया अनुच्छेद', 'नया पैराग्राफ', 'नई लाइन', 'नयी लाइन', 'ಹೊಸ ಪ್ಯಾರಾ', 'ಹೊಸ ಪ್ಯಾರಾಗ್ರಾಫ್', 'ಹೊಸ ಸಾಲು', 'புதிய பத்தி', 'புதிய வரி', 'புது வரி', 'కొత్త పేరా', 'కొత్త పేరాగ్రాఫ్', 'కొత్త లైన్'] },
];

/** Marks that speech-to-text writes by itself. */
const AUTO = '.,;:!?।';
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** One pattern per rule. A phrase is a whole word: letters or vowel signs may not touch it. */
const PATTERNS = RULES.map((r) => {
  const alt = r.phrases
    .slice()
    .sort((a, b) => b.length - a.length)
    .map((p) => esc(p).replace(/ /g, '[\\s\\u200c]*'))
    .join('|');
  // English: "a comma", "the full stop" are words about punctuation, not a mark. Keep them.
  const guard = r.english ? '(?<!\\b(?:a|an|the)\\s+)' : '';
  // The mark replaces a mark that speech-to-text wrote just before it. A new line keeps it.
  const before = r.mark === '\n' ? '\\s*' : `[\\s${AUTO}]*`;
  return { mark: r.mark, re: new RegExp(`${before}${guard}(?<![\\p{L}\\p{M}])(?:${alt})(?![\\p{L}\\p{M}])[${AUTO}]*`, 'giu') };
});

/** Capital letter after a sentence mark, for Latin text. */
function capitalize(s: string): string {
  return s.replace(/([.!?]\s+|\n)([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase());
}

/**
 * Change spoken punctuation in prose to marks. "water boils comma then full stop" → "water boils, then."
 * A new line is kept only inside the text: a take is its own paragraph already.
 */
export function applySpokenPunctuation(text: string): string {
  let out = text;
  let changed = false;
  for (const { mark, re } of PATTERNS) {
    out = out.replace(re, () => {
      changed = true;
      return mark === '\n' ? '\n' : `${mark} `;
    });
  }
  if (!changed) return text;
  out = out
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/^\s+|\s+$/g, '');
  return capitalize(out);
}

/**
 * The mark when the whole take is only spoken punctuation ("full stop"), else null.
 * Such a take adds its mark to the end of the last part.
 */
export function onlySpokenMark(text: string): string | null {
  const t = text.trim();
  if (!t) return null;
  const out = applySpokenPunctuation(t);
  if (out === t) return null;
  const marks = out.replace(/\s/g, '');
  // "new paragraph" alone: the next take is a new paragraph anyway.
  if (!marks) return '\n';
  return [...marks].every((c) => AUTO.includes(c)) ? marks.slice(-1) : null;
}

/** Put a mark at the end of text. A mark that is there already is replaced. */
export function endWithMark(text: string, mark: string): string {
  return text.replace(/[\s.,;:!?।]*$/u, '') + mark;
}
