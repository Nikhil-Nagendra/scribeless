// LaTeX to English words, for read-back with text to speech.
// The words describe what is WRITTEN, so the student can check it.
// The words use the same phrases that the formatter accepts.

type LT =
  | { t: 'cmd'; v: string }
  | { t: 'ch'; v: string }
  | { t: 'num'; v: string }
  | { t: 'text'; v: string }
  | { t: 'open' }
  | { t: 'close' };

const GREEK_LOWER = new Set([
  'alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta', 'iota', 'kappa', 'lambda',
  'mu', 'nu', 'xi', 'pi', 'rho', 'sigma', 'tau', 'upsilon', 'phi', 'chi', 'psi', 'omega',
]);
const GREEK_VARIANTS = new Map([
  ['varepsilon', 'epsilon'], ['varphi', 'phi'], ['vartheta', 'theta'], ['varpi', 'pi'], ['varrho', 'rho'],
  ['varsigma', 'sigma'],
]);

const FUNCTION_WORDS = new Map([
  ['sin', 'sine'], ['cos', 'cosine'], ['tan', 'tangent'], ['sec', 'secant'], ['csc', 'cosecant'],
  ['cot', 'cotangent'], ['log', 'log'], ['ln', 'natural log'], ['exp', 'exp'], ['sinh', 'sinh'],
  ['cosh', 'cosh'], ['tanh', 'tanh'], ['arcsin', 'arc sine'], ['arccos', 'arc cosine'], ['arctan', 'arc tangent'],
]);

const BIG_OPS = new Map([
  ['int', 'integral'], ['iint', 'double integral'], ['oint', 'contour integral'], ['sum', 'sum'], ['prod', 'product'],
]);

const CMD_WORDS = new Map([
  ['times', 'times'], ['cdot', 'dot'], ['div', 'divided by'], ['pm', 'plus or minus'], ['mp', 'minus or plus'],
  ['neq', 'is not equal to'], ['ne', 'is not equal to'], ['leq', 'is less than or equal to'],
  ['le', 'is less than or equal to'], ['geq', 'is greater than or equal to'], ['ge', 'is greater than or equal to'],
  ['approx', 'is approximately equal to'], ['infty', 'infinity'], ['therefore', 'therefore'],
  ['because', 'because'], ['implies', 'implies'], ['iff', 'if and only if'], ['forall', 'for all'],
  ['exists', 'there exists'], ['in', 'is an element of'], ['to', 'approaches'], ['rightarrow', 'approaches'],
  ['circ', 'degrees'], ['bmod', 'mod'], ['mod', 'mod'], ['cdots', 'dot dot dot'], ['ldots', 'dot dot dot'],
  ['dots', 'dot dot dot'], ['prime', 'prime'], ['partial', 'partial'], ['nabla', 'nabla'],
  ['equiv', 'is equivalent to'], ['propto', 'is proportional to'], ['cup', 'union'], ['cap', 'intersection'],
  ['subset', 'is a subset of'], ['emptyset', 'empty set'], ['angle', 'angle'], ['textbackslash', 'backslash'],
  ['lbrace', 'open curly bracket'], ['rbrace', 'close curly bracket'],
]);

const CH_WORDS = new Map([
  ['+', 'plus'], ['-', 'minus'], ['=', 'equals'], ['<', 'is less than'], ['>', 'is greater than'],
  ['(', 'open bracket'], [')', 'close bracket'], ['[', 'open square bracket'], [']', 'close square bracket'],
  ['\\{', 'open curly bracket'], ['\\}', 'close curly bracket'], [',', 'comma'], ['!', 'factorial'],
  ['%', 'percent'], ["'", 'prime'], ['|', 'vertical bar'], ['/', 'over'], ['*', 'times'], ['.', 'point'],
  [':', 'colon'], ['&', 'and'], ['#', 'hash'], ['$', 'dollar'], ['_', 'underscore'], ['~', 'tilde'],
]);

const ORDINAL_WORDS = new Map([
  ['1', 'first'], ['2', 'second'], ['3', 'third'], ['4', 'fourth'], ['5', 'fifth'], ['6', 'sixth'],
  ['7', 'seventh'], ['8', 'eighth'], ['9', 'ninth'], ['10', 'tenth'],
]);

const SKIP_CMDS = new Set(['quad', 'qquad', 'displaystyle', 'limits', 'nolimits', 'left.', 'right.']);
const WRAP_CMDS = new Set([
  'mathrm', 'mathbf', 'mathit', 'mathsf', 'mathtt', 'mathcal', 'mathbb', 'boldsymbol', 'operatorname', 'mathop',
]);

function unescapeText(s: string): string {
  return s
    .replace(/\\textbackslash\{\}/g, '\\')
    .replace(/\\textasciicircum\{\}/g, '^')
    .replace(/\\textasciitilde\{\}/g, '~')
    .replace(/\\(.)/g, '$1');
}

function lexLatex(s: string): LT[] {
  const out: LT[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (c === '\\') {
      const m = /^\\([A-Za-z]+)/.exec(s.slice(i));
      if (m) {
        i += m[0].length;
        const name = m[1];
        if (name === 'text' || name === 'textrm' || name === 'mbox' || name === 'textit' || name === 'textbf') {
          while (s[i] === ' ') i++;
          if (s[i] === '{') {
            // Read a balanced group. Escaped braces do not count.
            let depth = 0;
            let j = i;
            for (; j < s.length; j++) {
              if (s[j] === '\\') {
                j++;
                continue;
              }
              if (s[j] === '{') depth++;
              else if (s[j] === '}') {
                depth--;
                if (depth === 0) break;
              }
            }
            out.push({ t: 'text', v: unescapeText(s.slice(i + 1, j)) });
            i = j + 1;
            continue;
          }
        }
        out.push({ t: 'cmd', v: name });
        continue;
      }
      const n = s[i + 1] ?? '';
      i += 2;
      if (n === '{' || n === '}') out.push({ t: 'ch', v: `\\${n}` });
      else if ('%$&#_'.includes(n) && n !== '') out.push({ t: 'ch', v: n });
      else if (n === '|') out.push({ t: 'ch', v: '|' });
      // Spacing commands such as "\," and "\ " have no words.
      continue;
    }
    if (c === '{') {
      if (s.startsWith('{,}', i)) {
        out.push({ t: 'ch', v: ',' });
        i += 3;
        continue;
      }
      out.push({ t: 'open' });
      i++;
      continue;
    }
    if (c === '}') {
      out.push({ t: 'close' });
      i++;
      continue;
    }
    if (/[0-9]/.test(c)) {
      const m = /^[0-9]+(?:\{,\}[0-9]{3})*(?:\.[0-9]+)?/.exec(s.slice(i));
      const v = m ? m[0] : c;
      out.push({ t: 'num', v: v.replace(/\{,\}/g, ',') });
      i += v.length;
      continue;
    }
    out.push({ t: 'ch', v: c });
    i++;
  }
  return out;
}

function isSimple(a: LT[]): boolean {
  if (a.length !== 1) return false;
  const t = a[0];
  if (t.t === 'num') return true;
  if (t.t === 'ch') return /^[A-Za-z]$/.test(t.v);
  if (t.t === 'cmd') return GREEK_LOWER.has(t.v.toLowerCase()) || GREEK_VARIANTS.has(t.v) || t.v === 'infty';
  return false;
}

class Speaker {
  toks: LT[];
  i = 0;
  absDepth = 0;

  constructor(toks: LT[]) {
    this.toks = toks;
  }

  all(): string[] {
    const out: string[] = [];
    while (this.i < this.toks.length) out.push(...this.one());
    return out;
  }

  /** Read a braced group. The current token must be "open". */
  readGroup(): LT[] {
    let depth = 0;
    const start = this.i;
    for (; this.i < this.toks.length; this.i++) {
      const t = this.toks[this.i];
      if (t.t === 'open') depth++;
      else if (t.t === 'close') {
        depth--;
        if (depth === 0) {
          this.i++;
          return this.toks.slice(start + 1, this.i - 1);
        }
      }
    }
    return this.toks.slice(start + 1);
  }

  readArg(): LT[] {
    const t = this.toks[this.i];
    if (!t) return [];
    if (t.t === 'open') return this.readGroup();
    this.i++;
    return [t];
  }

  readOpt(): LT[] | null {
    const t = this.toks[this.i];
    if (!t || t.t !== 'ch' || t.v !== '[') return null;
    const start = ++this.i;
    let depth = 0;
    for (; this.i < this.toks.length; this.i++) {
      const u = this.toks[this.i];
      if (u.t === 'open') depth++;
      else if (u.t === 'close') depth--;
      else if (depth === 0 && u.t === 'ch' && u.v === ']') {
        this.i++;
        return this.toks.slice(start, this.i - 1);
      }
    }
    return this.toks.slice(start);
  }

  peekCh(v: string): boolean {
    const t = this.toks[this.i];
    return !!t && t.t === 'ch' && t.v === v;
  }

  supWords(a: LT[], afterFn: boolean): string[] {
    if (a.length === 1 && a[0].t === 'num' && a[0].v === '2') return ['squared'];
    if (a.length === 1 && a[0].t === 'num' && a[0].v === '3') return ['cubed'];
    if (a.length === 1 && a[0].t === 'cmd' && a[0].v === 'circ') return ['degrees'];
    if (a.length === 1 && a[0].t === 'cmd' && a[0].v === 'prime') return ['prime'];
    const w = speakTokens(a);
    if (afterFn && w.join(' ') === 'minus 1') return ['inverse'];
    if (isSimple(a)) return ['to the power', ...w];
    return ['to the power', ...w, 'end power'];
  }

  subWords(a: LT[]): string[] {
    const w = speakTokens(a);
    return isSimple(a) ? ['sub', ...w] : ['sub', ...w, 'end sub'];
  }

  /** Read "_{...}" and "^{...}" after a big operator, in either order. */
  bounds(): { lo: LT[] | null; hi: LT[] | null } {
    let lo: LT[] | null = null;
    let hi: LT[] | null = null;
    for (let k = 0; k < 3; k++) {
      const t = this.toks[this.i];
      if (t && t.t === 'cmd' && (t.v === 'limits' || t.v === 'nolimits')) {
        this.i++;
      } else if (this.peekCh('_') && lo === null) {
        this.i++;
        lo = this.readArg();
      } else if (this.peekCh('^') && hi === null) {
        this.i++;
        hi = this.readArg();
      }
    }
    return { lo, hi };
  }

  one(): string[] {
    const t = this.toks[this.i++];
    switch (t.t) {
      case 'num':
        return [t.v];
      case 'text':
        return t.v.trim() ? [t.v.trim()] : [];
      case 'open':
        this.i--;
        return speakTokens(this.readGroup());
      case 'close':
        return [];
      case 'ch':
        return this.ch(t.v);
      case 'cmd':
        return this.cmd(t.v);
    }
  }

  ch(v: string): string[] {
    if (v === '^') return this.supWords(this.readArg(), false);
    if (v === '_') return this.subWords(this.readArg());
    if (/^[a-z]$/.test(v)) return [v];
    if (/^[A-Z]$/.test(v)) return ['capital', v];
    return [CH_WORDS.get(v) ?? v];
  }

  delim(open: boolean): string[] {
    const t = this.toks[this.i++];
    if (!t) return [];
    if (t.t === 'ch' && t.v === '|') {
      if (open) {
        this.absDepth++;
        return ['absolute value of'];
      }
      if (this.absDepth > 0) this.absDepth--;
      return ['end absolute value'];
    }
    if (t.t === 'ch' && t.v === '.') return [];
    if (t.t === 'ch') return this.ch(t.v);
    if (t.t === 'cmd') return this.cmd(t.v);
    return [];
  }

  cmd(v: string): string[] {
    if (v === 'frac' || v === 'dfrac' || v === 'tfrac') {
      const a = this.readArg();
      const b = this.readArg();
      return ['fraction', ...speakTokens(a), 'over', ...speakTokens(b), 'end fraction'];
    }
    if (v === 'sqrt') {
      const idx = this.readOpt();
      const a = this.readArg();
      let head = 'square root of';
      if (idx) {
        const iw = speakTokens(idx).join(' ');
        if (iw === '3') head = 'cube root of';
        else head = `${ORDINAL_WORDS.get(iw) ?? `${iw}th`} root of`;
      }
      return [head, ...speakTokens(a), ...(isSimple(a) ? [] : ['end root'])];
    }
    if (v === 'left') return this.delim(true);
    if (v === 'right') return this.delim(false);

    const big = BIG_OPS.get(v);
    if (big) {
      const { lo, hi } = this.bounds();
      const out = [big];
      if (lo) out.push('from', ...speakTokens(lo));
      if (hi) out.push('to', ...speakTokens(hi));
      out.push('of');
      return out;
    }
    if (v === 'lim') {
      const { lo } = this.bounds();
      return lo ? ['limit as', ...speakTokens(lo), 'of'] : ['limit of'];
    }

    const fn = FUNCTION_WORDS.get(v);
    if (fn) {
      const out = [fn];
      for (let k = 0; k < 2; k++) {
        if (this.peekCh('_')) {
          this.i++;
          out.push('base', ...speakTokens(this.readArg()));
        } else if (this.peekCh('^')) {
          this.i++;
          out.push(...this.supWords(this.readArg(), true));
        }
      }
      out.push('of');
      return out;
    }

    if (GREEK_LOWER.has(v)) return [v];
    const variant = GREEK_VARIANTS.get(v);
    if (variant) return [variant];
    if (GREEK_LOWER.has(v.toLowerCase())) return ['capital', v.toLowerCase()];

    if (v === 'vec') return ['vector', ...speakTokens(this.readArg())];
    if (v === 'bar' || v === 'overline') return [...speakTokens(this.readArg()), 'bar'];
    if (v === 'hat' || v === 'widehat') return [...speakTokens(this.readArg()), 'hat'];
    if (v === 'dot') return [...speakTokens(this.readArg()), 'dot'];
    if (WRAP_CMDS.has(v)) return speakTokens(this.readArg());
    if (SKIP_CMDS.has(v)) return [];

    return [CMD_WORDS.get(v) ?? v];
  }
}

function speakTokens(toks: LT[]): string[] {
  return new Speaker(toks).all();
}

/** Turn LaTeX into English words. The same input always gives the same output. */
export function latexToSpeech(latex: string): string {
  return speakTokens(lexLatex(latex))
    .filter((w) => w !== '')
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}
