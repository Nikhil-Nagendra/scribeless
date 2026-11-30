// Split a spoken-maths transcript into tokens.
// Whisper output can mix words, digits and symbols. This lexer accepts all three.

import { isKnownWord } from './vocab';

export interface Tok {
  t: 'num' | 'word' | 'sym' | 'ord';
  /** Normal form. Words are lower case. */
  v: string;
  /** The exact text from the transcript. */
  raw: string;
  /** True when the token touches the previous token (no space between). */
  glued: boolean;
}

const SUP_DIGITS = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const SUB_DIGITS = '₀₁₂₃₄₅₆₇₈₉';

const CHAR_WORDS = new Map<string, string[]>([
  ['π', ['pi']], ['θ', ['theta']], ['α', ['alpha']], ['β', ['beta']], ['γ', ['gamma']],
  ['δ', ['delta']], ['λ', ['lambda']], ['μ', ['mu']], ['σ', ['sigma']], ['φ', ['phi']],
  ['ω', ['omega']], ['ε', ['epsilon']], ['Δ', ['capital', 'delta']], ['Ω', ['capital', 'omega']],
  ['∑', ['sum']], ['Σ', ['sum']], ['∏', ['product']], ['∫', ['integral']], ['√', ['sqrt']],
  ['∞', ['infinity']], ['°', ['degrees']], ['·', ['dot']], ['⋅', ['dot']], ['∴', ['therefore']],
]);

const CHAR_SYMS = new Map<string, string>([
  ['+', '+'], ['*', '*'], ['/', '/'], ['=', '='], ['<', '<'], ['>', '>'], ['(', '('], [')', ')'],
  ['[', '['], [']', ']'], ['{', '{'], ['}', '}'], ['|', '|'], ['^', '^'], ['_', '_'], ['%', '%'],
  ["'", "'"], ['×', '*'], ['✕', '*'], ['÷', '÷'], ['±', '±'], ['∓', '∓'], ['≠', '≠'], ['≤', '≤'],
  ['≥', '≥'], ['≈', '≈'], ['→', '→'], ['∈', '∈'], ['∀', '∀'], ['∃', '∃'], ['′', "'"],
]);

/** Whisper sentence punctuation. The lexer drops it. */
const DROP = new Set(['.', ',', '!', '?', ';', ':', '"', '“', '”', '…']);

const MINUS_CHARS = new Set(['-', '−', '–', '—']);

/** Words like "dx" that mean "d x". */
const DIFF_WORD = /^d[xyztuvrs]$/;

const isSpace = (c: string | undefined) => c === undefined || /\s/.test(c);

export function lex(src: string): Tok[] {
  const s = src.replace(/[’‘]/g, "'");
  const out: Tok[] = [];
  let lastEnd = -2;
  const push = (t: Tok['t'], v: string, raw: string, start: number, end: number) => {
    out.push({ t, v, raw, glued: start === lastEnd });
    lastEnd = end;
  };

  let i = 0;
  while (i < s.length) {
    const c = s[i];
    const rest = s.slice(i);

    if (/\s/.test(c)) {
      i++;
      continue;
    }

    // Numbers. Keep a decimal point. Accept "1,000" as one number.
    if (/[0-9]/.test(c)) {
      const m = /^[0-9]+(?:,[0-9]{3}(?![0-9]))*(?:\.[0-9]+)?/.exec(rest);
      const num = m ? m[0] : c;
      const end = i + num.length;
      const om = /^(st|nd|rd|th)(?![A-Za-z])/i.exec(s.slice(end));
      if (om && !num.includes('.')) {
        push('ord', num.replace(/,/g, ''), num + om[0], i, end + om[0].length);
        i = end + om[0].length;
      } else {
        push('num', num, num, i, end);
        i = end;
      }
      continue;
    }

    // Words.
    if (/[A-Za-z]/.test(c)) {
      const m = /^[A-Za-z]+(?:'[A-Za-z]+)*/.exec(rest);
      const raw = m ? m[0] : c;
      const lower = raw.toLowerCase();
      const end = i + raw.length;
      const afterNum = out.length > 0 && out[out.length - 1].t === 'num' && lastEnd === i;
      if (DIFF_WORD.test(lower)) {
        push('word', 'd', raw[0], i, i + 1);
        push('word', lower[1], raw[1], i + 1, end);
      } else if (afterNum && raw.length > 1 && !isKnownWord(lower)) {
        // "2xy" means 2 x y.
        for (let k = 0; k < raw.length; k++) push('word', lower[k], raw[k], i + k, i + k + 1);
      } else {
        push('word', lower, raw, i, end);
      }
      i = end;
      continue;
    }

    // Minus signs and hyphens.
    if (MINUS_CHARS.has(c)) {
      if (s[i + 1] === '>') {
        push('sym', '→', '->', i, i + 2);
        i += 2;
        continue;
      }
      const left = /[A-Za-z]+$/.exec(s.slice(0, i));
      const right = /^[A-Za-z]+/.exec(s.slice(i + 1));
      if (c === '-' && left && right && (left[0].length > 1 || right[0].length > 1)) {
        // A hyphen inside words, for example "x-squared", is a space.
        i++;
        continue;
      }
      push('sym', '-', c, i, i + 1);
      i++;
      continue;
    }

    // Two-character relations.
    const two = s.slice(i, i + 2);
    if (two === '<=' || two === '>=' || two === '!=') {
      push('sym', two === '<=' ? '≤' : two === '>=' ? '≥' : '≠', two, i, i + 2);
      i += 2;
      continue;
    }

    // Superscript digits, for example "x²" or "x⁻¹".
    if (SUP_DIGITS.includes(c) || c === '⁻') {
      let j = i;
      let neg = false;
      if (s[j] === '⁻') {
        neg = true;
        j++;
      }
      let d = '';
      while (j < s.length && SUP_DIGITS.includes(s[j])) {
        d += String(SUP_DIGITS.indexOf(s[j]));
        j++;
      }
      const raw = s.slice(i, j);
      if (!neg && d === '2') push('word', 'squared', raw, i, j);
      else if (!neg && d === '3') push('word', 'cubed', raw, i, j);
      else {
        push('sym', '^', raw, i, i);
        if (neg) push('sym', '-', raw, i, i);
        if (d) push('num', d, raw, i, j);
      }
      i = Math.max(j, i + 1);
      continue;
    }

    // Subscript digits, for example "x₁".
    if (SUB_DIGITS.includes(c)) {
      let j = i;
      let d = '';
      while (j < s.length && SUB_DIGITS.includes(s[j])) {
        d += String(SUB_DIGITS.indexOf(s[j]));
        j++;
      }
      push('sym', '_', s.slice(i, j), i, i);
      push('num', d, s.slice(i, j), i, j);
      i = j;
      continue;
    }

    const words = CHAR_WORDS.get(c);
    if (words) {
      for (const w of words) push('word', w, c, i, i + 1);
      i++;
      continue;
    }

    // A comma or "!" that touches the next character is a real symbol.
    if ((c === ',' || c === '!') && !isSpace(s[i + 1]) && !DROP.has(s[i + 1])) {
      push('sym', c, c, i, i + 1);
      i++;
      continue;
    }

    if (DROP.has(c)) {
      i++;
      continue;
    }

    const sym = CHAR_SYMS.get(c);
    if (sym) {
      push('sym', sym, c, i, i + 1);
      i++;
      continue;
    }

    // Unknown character. The parser keeps it as text.
    const cp = String.fromCodePoint(s.codePointAt(i) ?? 0);
    push('word', cp, cp, i, i + cp.length);
    i += cp.length;
  }
  return out;
}
