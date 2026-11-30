// Spoken maths to LaTeX. A recursive-descent parser with fixed rules.
//
// Precedence, from loose to tight:
//   sequence  : chain chain ...            (unparsed words become \text{...})
//   chain     : relation (comma relation)*
//   relation  : additive (rel-op additive)*
//   additive  : term ((plus | minus | plus or minus) term | all over term)*
//   term      : juxt ((times | dot | divided by | over | mod) juxt)*
//   juxt      : unary postfix*             (implicit multiplication, "2x")
//   unary     : (minus | negative)* postfix
//   postfix   : primary (squared | to the power of X | sub X | factorial | ...)*

import { escapeLatexText } from './escape';
import { lex, type Tok } from './lexer';
import * as V from './vocab';

type Kind = 'num' | 'letter' | 'group' | 'text' | 'other';

interface Node {
  tex: string;
  kind: Kind;
  /** True when the node already has a superscript. */
  sup?: boolean;
  /** True when the node already has a subscript. */
  sub?: boolean;
  /** For bracket groups: the content without the brackets. */
  inner?: string;
  /** For bracket groups: the bracket type. */
  open?: '(' | '[' | '{';
}

type Stop = (p: Parser) => boolean;

const REL_SYMS = new Map<string, string>([
  ['=', '='], ['≠', '\\neq'], ['<', '<'], ['>', '>'], ['≤', '\\leq'], ['≥', '\\geq'],
  ['≈', '\\approx'], ['∈', '\\in'], ['→', '\\to'],
]);

const REL_WORDS: [string[], string][] = (
  [
    ['less than or equal to', '\\leq'], ['less than or equals', '\\leq'], ['less than or equal', '\\leq'],
    ['greater than or equal to', '\\geq'], ['greater than or equals', '\\geq'], ['greater than or equal', '\\geq'],
    ['not equal to', '\\neq'], ['not equals', '\\neq'], ['does not equal', '\\neq'], ['not equal', '\\neq'],
    ['approximately equal to', '\\approx'], ['approximately equals', '\\approx'], ['approximately', '\\approx'],
    ['less than', '<'], ['greater than', '>'],
    ['equal to', '='], ['equals', '='], ['equal', '='],
    ['if and only if', '\\iff'], ['implies', '\\implies'],
    ['an element of', '\\in'], ['element of', '\\in'], ['a member of', '\\in'], ['member of', '\\in'],
    ['belongs to', '\\in'],
  ] as [string, string][]
)
  .map(([p, t]): [string[], string] => [p.split(' '), t])
  .sort((a, b) => b[0].length - a[0].length);

const ROUND = 'bracket|brackets|paren|parens|parenthesis|parentheses';

/** Join two pieces with an operator. Command operators get spaces. */
function opJoin(l: string, op: string, r: string): string {
  if (op.startsWith('\\')) return `${l} ${op} ${r}`.trim();
  return `${l}${op}${r}`;
}

/** Join two factors with no operator (implicit multiplication). */
export function juxtJoin(a: string, b: string): string {
  if (!a) return b;
  if (!b) return a;
  if ((a.includes('\\text{') && a.endsWith('}')) || b.startsWith('\\text{')) return `${a}\\ ${b}`;
  if (/\\[a-zA-Z]+$/.test(a) && /^[a-zA-Z0-9]/.test(b)) return `${a} ${b}`;
  if (/[0-9]$/.test(a) && /^[0-9.]/.test(b)) return `${a}\\,${b}`;
  return `${a}${b}`;
}

function sup(n: Node, x: string): Node {
  const base = n.sup ? `{${n.tex}}` : n.tex;
  return { tex: `${base}^{${x}}`, kind: n.kind === 'letter' ? 'letter' : 'other', sup: true, sub: n.sub };
}

function sub(n: Node, x: string): Node {
  const base = n.sub ? `{${n.tex}}` : n.tex;
  return { tex: `${base}_{${x}}`, kind: n.kind === 'letter' ? 'letter' : 'other', sup: n.sup, sub: true };
}

function bareInner(n: Node): string {
  return n.kind === 'group' && (n.open === '(' || n.open === '{') ? (n.inner ?? '') : n.tex;
}

export class Parser {
  toks: Tok[];
  i = 0;
  warnings: string[] = [];
  stops: Stop[] = [];

  constructor(toks: Tok[]) {
    this.toks = toks;
  }

  // ---------- Token helpers ----------

  peek(k = 0): Tok | undefined {
    return this.toks[this.i + k];
  }

  w(k = 0): string | undefined {
    const t = this.peek(k);
    return t && t.t === 'word' ? t.v : undefined;
  }

  sym(k = 0): string | undefined {
    const t = this.peek(k);
    return t && t.t === 'sym' ? t.v : undefined;
  }

  atEnd(): boolean {
    return this.i >= this.toks.length;
  }

  /** Match words at an offset. Each item can hold alternatives split by "|". */
  isSeq(seq: string[], off = 0): boolean {
    for (let k = 0; k < seq.length; k++) {
      const w = this.w(off + k);
      if (w === undefined || !seq[k].split('|').includes(w)) return false;
    }
    return true;
  }

  eat(...seq: string[]): boolean {
    if (!this.isSeq(seq)) return false;
    this.i += seq.length;
    return true;
  }

  eatSym(s: string): boolean {
    if (this.sym() !== s) return false;
    this.i++;
    return true;
  }

  atStop(): boolean {
    return !this.atEnd() && this.stops.some((s) => s(this));
  }

  stopAt(off: number): boolean {
    this.i += off;
    const r = this.atStop();
    this.i -= off;
    return r;
  }

  /** Run fn with extra stop rules. When replace is true, the old rules do not apply. */
  with<T>(stops: Stop[], replace: boolean, fn: () => T): T {
    const saved = this.stops;
    this.stops = replace ? stops : [...saved, ...stops];
    try {
      return fn();
    } finally {
      this.stops = saved;
    }
  }

  warn(m: string): void {
    if (!this.warnings.includes(m)) this.warnings.push(m);
  }

  isSignStart(): boolean {
    return this.w() === 'minus' || this.w() === 'negative' || this.sym() === '-';
  }

  /** A single letter, a letter alias, a Greek name or a capital letter. */
  letterAt(off: number): { tex: string; len: number } | null {
    const w = this.w(off);
    if (w === undefined) return null;
    if (/^[a-z]$/.test(w)) return { tex: w, len: 1 };
    const alias = V.LETTER_ALIASES.get(w);
    if (alias) return { tex: alias, len: 1 };
    const g = V.GREEK.get(w);
    if (g) return { tex: `\\${g}`, len: 1 };
    let len = 0;
    if (V.CAPITAL_WORDS.has(w)) len = 1;
    else if (w === 'upper' && this.w(off + 1) === 'case') len = 2;
    if (len === 0) return null;
    const n = this.w(off + len);
    if (n === undefined) return null;
    if (/^[a-z]$/.test(n)) return { tex: n.toUpperCase(), len: len + 1 };
    const a = V.LETTER_ALIASES.get(n);
    if (a) return { tex: a.toUpperCase(), len: len + 1 };
    const gc = V.GREEK.get(n);
    if (gc) return { tex: V.GREEK_CAPITAL.get(gc) ?? n, len: len + 1 };
    return null;
  }

  isOpener(): { kind: '(' | '[' | '{'; len: number } | null {
    if (this.isSeq(['open|left', 'square', 'bracket|brackets'])) return { kind: '[', len: 3 };
    if (this.isSeq(['open|left', 'curly', 'bracket|brackets|brace|braces'])) return { kind: '{', len: 3 };
    if (this.isSeq(['open|left', 'brace|braces'])) return { kind: '{', len: 2 };
    if (this.isSeq(['open|left', ROUND])) return { kind: '(', len: 2 };
    return null;
  }

  isCloser(): { kind: '(' | '[' | '{'; len: number } | null {
    const s = this.sym();
    if (s === ')') return { kind: '(', len: 1 };
    if (s === ']') return { kind: '[', len: 1 };
    if (s === '}') return { kind: '{', len: 1 };
    if (this.isSeq(['close|right', 'square', 'bracket|brackets'])) return { kind: '[', len: 3 };
    if (this.isSeq(['close|right', 'curly', 'bracket|brackets|brace|braces'])) return { kind: '{', len: 3 };
    if (this.isSeq(['close|right', 'brace|braces'])) return { kind: '{', len: 2 };
    if (this.isSeq(['close|right', ROUND])) return { kind: '(', len: 2 };
    return null;
  }

  /** Look ahead for "end <closer>". Nested openers must close first. */
  findEnd(openers: string[], closer: string): boolean {
    const names = closer.split('|');
    let depth = 0;
    for (let j = this.i; j < this.toks.length; j++) {
      const t = this.toks[j];
      if (t.t !== 'word') continue;
      const nt = this.toks[j + 1];
      if (t.v === 'end' && nt && nt.t === 'word' && names.includes(nt.v)) {
        if (depth === 0) return true;
        depth--;
        j++;
        continue;
      }
      if (openers.includes(t.v)) depth++;
    }
    return false;
  }

  /** Parse until "end <closer>", then remove the end words. */
  untilEnd(closer: string): string {
    const tex = this.with([(p) => p.isSeq(['end', closer])], false, () => this.parseSeqTex());
    if (!this.eat('end', closer)) this.warn(`Missing "end ${closer.split('|')[0]}".`);
    return tex;
  }

  /** The differential "d x" at the current position. */
  diffAt(): { tex: string; len: number } | null {
    if (this.w() !== 'd') return null;
    const l = this.letterAt(1);
    return l ? { tex: l.tex, len: 1 + l.len } : null;
  }

  // ---------- Grammar ----------

  /** Parse everything until the end or a stop. Unknown tokens become text. */
  parseSeqTex(): string {
    let out = '';
    while (!this.atEnd() && !this.atStop()) {
      const start = this.i;
      const n = this.parseChain();
      if (n) out = juxtJoin(out, n.tex);
      if (this.i === start) out = juxtJoin(out, this.leftover());
    }
    return out;
  }

  leftover(): string {
    const c = this.isCloser();
    if (c) {
      this.i += c.len;
      this.warn('Extra close bracket.');
      return c.kind === '(' ? ')' : c.kind === '[' ? ']' : '\\}';
    }
    const t = this.toks[this.i++];
    if (t.t === 'word' && t.v === 'comma') return ',';
    this.warn(`Word "${t.raw}" not understood as maths; kept as text.`);
    return `\\text{${escapeLatexText(t.raw)}}`;
  }

  parseChain(): Node | null {
    let left = this.parseRel();
    if (!left) return null;
    while (!this.atEnd() && !this.atStop()) {
      if (!(this.eat('comma') || this.eatSym(','))) break;
      const r = this.parseRel();
      left = { tex: r ? `${left.tex}, ${r.tex}` : `${left.tex},`, kind: 'other' };
    }
    return left;
  }

  matchRel(left: Node | null): string | null {
    const s = this.sym();
    if (s !== undefined) {
      const r = REL_SYMS.get(s);
      if (r) this.i++;
      return r ?? null;
    }
    const off = this.w() === 'is' ? 1 : 0;
    for (const [seq, tex] of REL_WORDS) {
      if (this.isSeq(seq, off)) {
        this.i += off + seq.length;
        return tex;
      }
    }
    if (off === 1 && this.w(1) === 'in') {
      this.i += 2;
      return '\\in';
    }
    // "in" means "element of" only after a letter and before a set.
    if (this.w() === 'in' && left && /(^|[^a-zA-Z\\])[a-zA-Z]$/.test(left.tex)) {
      const setNext =
        V.CAPITAL_WORDS.has(this.w(1) ?? '') || this.isSeq(['upper', 'case'], 1) || this.sym(1) === '{' ||
        this.isSeq(['open|left', 'curly|brace|braces'], 1);
      if (setNext) {
        this.i++;
        return '\\in';
      }
    }
    return null;
  }

  parseRel(): Node | null {
    let left = this.parseAdd();
    while (!this.atEnd() && !this.atStop()) {
      const op = this.matchRel(left);
      if (!op) break;
      const right = this.parseAdd();
      if (!right) this.warn(`Nothing after "${op}".`);
      left = { tex: opJoin(left?.tex ?? '', op, right?.tex ?? ''), kind: 'other' };
    }
    return left;
  }

  parseAdd(): Node | null {
    let left = this.parseTerm();
    if (!left) return null;
    while (!this.atEnd() && !this.atStop()) {
      if (this.eat('all', 'over')) {
        const den = this.parseTerm();
        if (!den) this.warn('Nothing after "all over".');
        left = { tex: `\\frac{${left.tex}}{${den?.tex ?? ''}}`, kind: 'other' };
        continue;
      }
      let op: string | null = null;
      if (this.eat('plus', 'or', 'minus') || this.eatSym('±')) op = '\\pm';
      else if (this.eat('minus', 'or', 'plus') || this.eatSym('∓')) op = '\\mp';
      else if (this.eat('plus') || this.eatSym('+')) op = '+';
      else if (this.eat('minus') || this.eatSym('-')) op = '-';
      if (!op) break;
      const r = this.parseTerm();
      if (!r) this.warn(`Nothing after "${op}".`);
      left = { tex: opJoin(left.tex, op, r?.tex ?? ''), kind: 'other' };
    }
    return left;
  }

  parseTerm(): Node | null {
    let left = this.parseJuxt();
    if (!left) return null;
    while (!this.atEnd() && !this.atStop()) {
      let op: string | null = null;
      if (this.eat('times') || this.eat('multiplied', 'by') || this.eat('multiply', 'by') || this.eatSym('*')) {
        op = '\\times';
      } else if (this.eat('dot')) op = '\\cdot';
      else if (this.eat('divided', 'by') || this.eat('divide', 'by') || this.eatSym('÷')) op = '\\div';
      else if (this.eat('mod') || this.eat('modulo')) op = '\\bmod';
      else if (this.eat('over') || this.eatSym('/')) op = 'frac';
      if (!op) break;
      const r = this.parseJuxt();
      if (!r) this.warn(`Nothing after "${op === 'frac' ? 'over' : op}".`);
      left =
        op === 'frac'
          ? { tex: `\\frac{${left.tex}}{${r?.tex ?? ''}}`, kind: 'other' }
          : { tex: opJoin(left.tex, op, r?.tex ?? ''), kind: 'other' };
    }
    return left;
  }

  startsFactor(): boolean {
    const t = this.peek();
    if (!t) return false;
    if (t.t === 'num' || t.t === 'ord') return true;
    if (t.t === 'sym') return ['(', '[', '{', '|', '∀', '∃'].includes(t.v);
    if (this.isCloser()) return false;
    return !V.NON_PRIMARY.has(t.v);
  }

  parseJuxt(): Node | null {
    const first = this.parseUnary();
    if (!first) return null;
    let node = first;
    while (!this.atEnd() && !this.atStop() && this.startsFactor()) {
      const save = this.i;
      const n = this.parsePostfix();
      if (!n || this.i === save) {
        this.i = save;
        break;
      }
      node = { tex: juxtJoin(node.tex, n.tex), kind: 'other' };
    }
    return node;
  }

  parseUnary(): Node | null {
    if (this.atEnd() || this.atStop()) return null;
    let sign: string | null = null;
    if (this.eat('plus', 'or', 'minus') || this.eatSym('±')) sign = '\\pm ';
    else if (this.eat('minus', 'or', 'plus') || this.eatSym('∓')) sign = '\\mp ';
    else if (this.eat('minus') || this.eat('negative') || this.eatSym('-')) sign = '-';
    if (sign === null) return this.parsePostfix();
    const r = this.parseUnary();
    if (!r) {
      this.warn('Nothing after the minus sign.');
      return { tex: sign.trim(), kind: 'other' };
    }
    return { tex: sign + r.tex, kind: 'other' };
  }

  parsePostfix(): Node | null {
    const base = this.parsePrimary();
    return base ? this.applyPostfix(base) : null;
  }

  applyPostfix(start: Node): Node {
    let node = start;
    while (!this.atEnd() && !this.atStop()) {
      if (this.eat('squared')) {
        node = sup(node, '2');
        continue;
      }
      if (this.eat('cubed')) {
        node = sup(node, '3');
        continue;
      }
      const e = this.tryExponent();
      if (e !== null) {
        node = sup(node, e);
        continue;
      }
      if (this.eat('subscript') || this.eat('sub') || this.eatSym('_')) {
        const x = this.findEnd(['sub', 'subscript'], 'sub|subscript') ? this.untilEnd('sub|subscript') : this.atomTex(false);
        node = sub(node, x);
        continue;
      }
      if (this.eat('factorial') || this.eatSym('!')) {
        node = { tex: `${node.tex}!`, kind: 'other' };
        continue;
      }
      if (this.eat('percent') || this.eat('per', 'cent') || this.eatSym('%')) {
        node = { tex: `${node.tex}\\%`, kind: 'other' };
        continue;
      }
      if (this.eat('degrees') || this.eat('degree')) {
        node = sup(node, '\\circ');
        continue;
      }
      if (this.eat('inverse')) {
        node = sup(node, '-1');
        continue;
      }
      if (this.eat('prime') || this.eatSym("'")) {
        const base = node.sup ? `{${node.tex}}` : node.tex;
        node = { tex: `${base}'`, kind: node.kind === 'letter' ? 'letter' : 'other', sup: true, sub: node.sub };
        continue;
      }
      if (this.eat('bar')) {
        node = { tex: `\\bar{${node.tex}}`, kind: node.kind === 'letter' ? 'letter' : 'other' };
        continue;
      }
      if (this.eat('hat')) {
        node = { tex: `\\hat{${node.tex}}`, kind: node.kind === 'letter' ? 'letter' : 'other' };
        continue;
      }
      // "f of x" is function notation.
      if (node.kind === 'letter' && this.w() === 'of') {
        this.i++;
        const a = this.atom(true);
        if (!a) this.warn('Nothing after "of".');
        node = { tex: `${node.tex}(${a ? bareInner(a) : ''})`, kind: 'other' };
        continue;
      }
      break;
    }
    return node;
  }

  /** Read "to the power of X" and similar. Return the exponent, or null. */
  tryExponent(): string | null {
    let power: boolean;
    if (this.eat('to', 'the', 'power', 'of') || this.eat('to', 'the', 'power')) power = true;
    else if (this.eat('raised', 'to', 'the', 'power', 'of') || this.eat('raised', 'to', 'the', 'power')) power = true;
    else if (this.eat('to', 'the') || this.eat('raised', 'to', 'the') || this.eat('raised', 'to') || this.eatSym('^')) {
      power = false;
    } else return null;
    if (power && this.findEnd(['power'], 'power')) return this.untilEnd('power');
    return this.expAtom();
  }

  expAtom(): string {
    const t = this.peek();
    if (!t || this.atStop()) {
      this.warn('Missing exponent.');
      return '';
    }
    if (t.t === 'ord') {
      this.i++;
      return t.v;
    }
    const w = this.w();
    if (w !== undefined) {
      const o = V.ORDINALS.get(w);
      if (o) {
        this.i++;
        return o;
      }
      const m = /^([a-z])th$/.exec(w);
      if (m) {
        this.i++;
        return m[1];
      }
      if (/^[a-z]$/.test(w) && this.w(1) === 'th') {
        this.i += 2;
        return w;
      }
    }
    return this.atomTex(false);
  }

  /** One atom: an optional sign and one primary. */
  atom(withPostfix: boolean): Node | null {
    let sign = '';
    if (this.eat('minus') || this.eat('negative') || this.eatSym('-')) sign = '-';
    const p = this.parsePrimary();
    if (!p) return sign ? { tex: sign, kind: 'other' } : null;
    const n = withPostfix ? this.applyPostfix(p) : p;
    return sign ? { tex: sign + bareInner(n), kind: 'other' } : n;
  }

  atomTex(withPostfix: boolean): string {
    const n = this.atom(withPostfix);
    if (!n) {
      this.warn('Missing value.');
      return '';
    }
    return bareInner(n);
  }

  // ---------- Primaries ----------

  parsePrimary(): Node | null {
    if (this.atEnd() || this.atStop()) return null;
    const t = this.toks[this.i];
    if (t.t === 'num') return this.digits();
    if (t.t === 'ord') {
      if (this.w(1) === 'root') {
        this.i += 2;
        return this.root(t.v);
      }
      return null;
    }
    if (t.t === 'sym') return this.symPrimary(t.v);
    return this.wordPrimary(t);
  }

  symPrimary(s: string): Node | null {
    if (s === '(' || s === '[' || s === '{') {
      this.i++;
      return this.group(s);
    }
    if (s === '|') {
      this.i++;
      const inner = this.with([(p) => p.sym() === '|'], true, () => this.parseSeqTex());
      if (!this.eatSym('|')) this.warn('Missing closing "|".');
      return { tex: `\\left|${inner}\\right|`, kind: 'other' };
    }
    if (s === '∀') {
      this.i++;
      return { tex: '\\forall', kind: 'other' };
    }
    if (s === '∃') {
      this.i++;
      return { tex: '\\exists', kind: 'other' };
    }
    return null;
  }

  group(kind: '(' | '[' | '{'): Node {
    const inner = this.with([(p) => p.isCloser() !== null], true, () => this.parseSeqTex());
    const c = this.isCloser();
    if (c) {
      this.i += c.len;
      if (c.kind !== kind) this.warn('Bracket types do not match.');
    } else this.warn('Missing close bracket.');
    const [o, cl] = kind === '(' ? ['(', ')'] : kind === '[' ? ['[', ']'] : ['\\{', '\\}'];
    return { tex: `${o}${inner}${cl}`, kind: 'group', inner, open: kind };
  }

  digits(): Node {
    const t = this.toks[this.i++];
    let tex = t.v.replace(/,/g, '{,}');
    if (/^[0-9]+$/.test(t.v)) {
      // "5 million" means 5000000.
      let n = Number(t.v);
      let scaled = false;
      for (;;) {
        const w = this.w() ?? '';
        const f = w === 'hundred' ? 100 : V.SCALES.get(w);
        if (f === undefined || this.atStop()) break;
        n *= f;
        scaled = true;
        this.i++;
      }
      if (scaled) tex = String(n);
    }
    return this.afterNumber({ tex, kind: 'num' });
  }

  /** Handle "two thirds" and glued letters such as "2x". */
  afterNumber(start: Node): Node {
    let node = start;
    const fw = this.w();
    const d = fw !== undefined ? V.FRACTION_WORDS.get(fw) : undefined;
    if (d !== undefined && !this.atStop()) {
      this.i++;
      node = { tex: `\\frac{${node.tex}}{${d}}`, kind: 'other' };
    }
    for (;;) {
      const t = this.peek();
      if (!t || !t.glued || t.t !== 'word') break;
      const l = this.letterAt(0);
      if (!l) break;
      this.i += l.len;
      node = { tex: juxtJoin(node.tex, l.tex), kind: 'other' };
    }
    return node;
  }

  isDigitAt(off: number): boolean {
    const t = this.peek(off);
    if (!t) return false;
    if (t.t === 'num') return /^[0-9]+$/.test(t.v);
    return t.t === 'word' && V.ONES.has(t.v);
  }

  numberWords(): Node {
    let total = 0;
    let cur = 0;
    let last = 'none';
    let lastScale = Infinity;
    let any = false;
    for (;;) {
      if (this.atStop()) break;
      const w = this.w();
      if (w === undefined) break;
      const one = V.ONES.get(w);
      const teen = V.TEENS.get(w);
      const ten = V.TENS.get(w);
      const sc = V.SCALES.get(w);
      if (one !== undefined) {
        if (one === 0) {
          if (last !== 'none') break;
          this.i++;
          any = true;
          break;
        }
        if (!['none', 'tens', 'hundred', 'scale'].includes(last)) break;
        cur += one;
        last = 'ones';
      } else if (teen !== undefined || ten !== undefined) {
        if (!['none', 'hundred', 'scale'].includes(last)) break;
        cur += (teen ?? ten) as number;
        last = teen !== undefined ? 'teen' : 'tens';
      } else if (w === 'hundred') {
        if (cur <= 0 || cur >= 100 || last === 'hundred' || last === 'scale') break;
        cur *= 100;
        last = 'hundred';
      } else if (sc !== undefined) {
        if (cur === 0 || sc >= lastScale) break;
        total += cur * sc;
        cur = 0;
        lastScale = sc;
        last = 'scale';
      } else if (w === 'and' && (last === 'hundred' || last === 'scale')) {
        const n = this.w(1) ?? '';
        if (!(V.ONES.has(n) || V.TEENS.has(n) || V.TENS.has(n))) break;
        this.i++;
        continue;
      } else break;
      this.i++;
      any = true;
    }
    let s = any ? String(total + cur) : '0';
    if (this.w() === 'point' && this.isDigitAt(1)) {
      this.i++;
      let digits = '';
      for (;;) {
        const t = this.peek();
        if (!t) break;
        if (t.t === 'word' && V.ONES.has(t.v)) digits += String(V.ONES.get(t.v));
        else if (t.t === 'num' && /^[0-9]+$/.test(t.v)) digits += t.v;
        else break;
        this.i++;
      }
      s += `.${digits}`;
    }
    return this.afterNumber({ tex: s, kind: 'num' });
  }

  wordPrimary(t: Tok): Node | null {
    const w = t.v;

    const op = this.isOpener();
    if (op) {
      this.i += op.len;
      return this.group(op.kind);
    }
    if (w === 'the' && V.AFTER_THE.has(this.w(1) ?? '')) {
      this.i++;
      return this.parsePrimary();
    }

    // Numbers.
    if (V.ONES.has(w) || V.TEENS.has(w) || V.TENS.has(w)) return this.numberWords();
    if (w === 'point' && this.isDigitAt(1)) return this.numberWords();

    // Roots.
    if (this.eat('square', 'root') || this.eat('sqrt') || this.eat('root')) return this.root(null);
    if (this.eat('cube', 'root')) return this.root('3');
    const ord = V.ORDINALS.get(w) ?? /^([a-z])th$/.exec(w)?.[1];
    if (ord !== undefined && this.w(1) === 'root') {
      this.i += 2;
      return this.root(ord);
    }

    // Absolute value.
    if (this.eat('absolute', 'value') || this.eat('modulus')) return this.abs();

    // Functions.
    if (this.isSeq(['natural', 'log|logarithm'])) {
      this.i += 2;
      return this.func('\\ln', false);
    }
    if (w === 'inverse') {
      const f = V.FUNCTIONS.get(this.w(1) ?? '');
      if (f) {
        this.i += 2;
        return this.func(f, true);
      }
    }
    const fn = V.FUNCTIONS.get(w);
    if (fn) {
      this.i++;
      return this.func(fn, false);
    }

    // Calculus and series.
    if (w === 'integral' || w === 'integrate') {
      this.i++;
      return this.integral();
    }
    if (w === 'sum' || w === 'summation') {
      this.i++;
      return this.bigOp('\\sum');
    }
    if (w === 'product') {
      this.i++;
      return this.bigOp('\\prod');
    }
    if (w === 'limit' || w === 'lim') {
      this.i++;
      return this.limit();
    }
    if (w === 'derivative') {
      this.i++;
      return this.derivative();
    }
    if (w === 'd') {
      const d = this.derivPattern();
      if (d) return d;
    }
    if (w === 'fraction' || w === 'frac') {
      this.i++;
      return this.fraction();
    }
    if (w === 'vector') {
      this.i++;
      const a = this.atom(false);
      if (!a) this.warn('Nothing after "vector".');
      return { tex: `\\vec{${a ? a.tex : ''}}`, kind: 'other' };
    }

    // Constants and logic words.
    const k = V.CONSTANTS.get(w);
    if (k) {
      this.i++;
      return { tex: k, kind: 'other' };
    }
    if (this.eat('for', 'all')) return { tex: '\\forall', kind: 'other' };
    if (this.eat('there', 'exists') || this.eat('there', 'exist')) return { tex: '\\exists', kind: 'other' };

    // Letters.
    const l = this.letterAt(0);
    if (l) {
      if (this.w(l.len) === 'th' && this.w(l.len + 1) === 'root') {
        this.i += l.len + 2;
        return this.root(l.tex);
      }
      this.i += l.len;
      return { tex: l.tex, kind: 'letter' };
    }

    if (V.NON_PRIMARY.has(w) || V.CAPITAL_WORDS.has(w)) return null;

    // Unknown word. Keep it, as text.
    this.i++;
    this.warn(`Word "${t.raw}" not understood as maths; kept as text.`);
    return { tex: `\\text{${escapeLatexText(t.raw)}}`, kind: 'text' };
  }

  root(index: string | null): Node {
    this.eat('of');
    const x = this.findEnd(['root'], 'root') ? this.untilEnd('root') : this.atomTex(true);
    return { tex: index ? `\\sqrt[${index}]{${x}}` : `\\sqrt{${x}}`, kind: 'other' };
  }

  abs(): Node {
    this.eat('of');
    let x: string;
    if (this.findEnd(['absolute', 'modulus'], 'absolute|modulus')) {
      x = this.untilEnd('absolute|modulus');
      this.eat('value');
    } else x = this.atomTex(true);
    return { tex: `\\left|${x}\\right|`, kind: 'other' };
  }

  func(cmd: string, inverse: boolean): Node {
    let head = cmd;
    if (cmd === '\\log' && (this.eat('base') || this.eat('to', 'the', 'base'))) head += `_{${this.atomTex(false)}}`;
    let power: string | null = inverse ? '-1' : null;
    while (!this.atEnd() && !this.atStop()) {
      if (this.eat('squared')) power = '2';
      else if (this.eat('cubed')) power = '3';
      else if (this.eat('inverse')) power = '-1';
      else if (this.isSeq(['to', 'the', 'power'])) power = this.tryExponent();
      else break;
    }
    if (power !== null) head += `^{${power}}`;
    this.eat('of');
    if (this.atEnd() || this.atStop() || !(this.startsFactor() || this.isSignStart())) {
      this.warn('Missing value after a function name.');
      return { tex: head, kind: 'other' };
    }
    const a = this.atom(true);
    if (!a) return { tex: head, kind: 'other' };
    if (a.kind === 'group' && a.open === '(') return { tex: `${head}\\left(${a.inner}\\right)`, kind: 'other' };
    if (a.kind === 'group' && a.open === '[') return { tex: `${head}\\left[${a.inner}\\right]`, kind: 'other' };
    return { tex: `${head} ${a.tex}`, kind: 'other' };
  }

  /** Upper limit. Up to "of" when "of" comes later, else one atom. */
  boundUntilOf(extra: Stop[]): string {
    let found = false;
    for (let j = this.i; j < this.toks.length; j++) {
      const t = this.toks[j];
      if (t.t === 'word' && t.v === 'of') {
        found = true;
        break;
      }
      const save = this.i;
      this.i = j;
      const d = this.diffAt();
      this.i = save;
      if (d) break;
    }
    if (found) return this.with([(p) => p.isSeq(['of']), ...extra], false, () => this.parseSeqTex());
    return this.with(extra, false, () => this.atomTex(true));
  }

  integral(): Node {
    const diff: Stop = (p) => p.diffAt() !== null;
    let lo: string | null = null;
    let hi: string | null = null;
    if (this.eat('from')) {
      lo = this.with([(p) => p.isSeq(['to']), diff], false, () => this.parseSeqTex());
      if (this.eat('to')) hi = this.boundUntilOf([diff]);
      else this.warn('Missing "to" in the integral limits.');
    }
    this.eat('of');
    const body = this.with([diff], false, () => this.parseSeqTex());
    const d = this.diffAt();
    let dtex = '';
    if (d) {
      this.i += d.len;
      dtex = `\\,d${d.tex}`;
    } else this.warn('Missing "d x" at the end of the integral.');
    let head = '\\int';
    if (lo !== null) head += `_{${lo}}`;
    if (hi !== null) head += `^{${hi}}`;
    return { tex: [head, body, dtex].filter((s) => s !== '').join(' '), kind: 'other' };
  }

  bigOp(cmd: string): Node {
    let head = cmd;
    if (this.eat('from')) {
      const lo = this.with([(p) => p.isSeq(['to'])], false, () => this.parseSeqTex());
      head += `_{${lo}}`;
      if (this.eat('to')) head += `^{${this.boundUntilOf([])}}`;
      else this.warn('Missing "to" in the limits.');
    }
    this.eat('of');
    const body = this.parseTerm();
    return { tex: body ? `${head} ${body.tex}` : head, kind: 'other' };
  }

  approachAt(): boolean {
    return (
      this.isSeq(['approaches|approaching|to']) || this.isSeq(['tends|tending|goes', 'to']) || this.sym() === '→'
    );
  }

  limit(): Node {
    let subTex: string | null = null;
    const l = this.letterAt(0);
    const hasAs = this.w() === 'as';
    if (hasAs || (l && (this.isSeq(['approaches|approaching|tends|tending|goes'], l.len) || this.sym(l.len) === '→'))) {
      if (hasAs) this.i++;
      const v = this.with([(p) => p.approachAt()], false, () => this.atomTex(true));
      if (
        this.eat('approaches') || this.eat('approaching') || this.eat('tends', 'to') ||
        this.eat('tending', 'to') || this.eat('goes', 'to') || this.eat('to') || this.eatSym('→')
      ) {
        subTex = `${v} \\to ${this.boundUntilOf([])}`;
      } else {
        this.warn('Missing "approaches" in the limit.');
        subTex = v;
      }
    }
    this.eat('of');
    const body = this.parseTerm();
    const head = subTex !== null ? `\\lim_{${subTex}}` : '\\lim';
    return { tex: body ? `${head} ${body.tex}` : head, kind: 'other' };
  }

  derivative(): Node {
    this.eat('of');
    let v: string;
    let body: string;
    if (this.eat('with', 'respect', 'to')) {
      v = this.atomTex(false);
      this.eat('of');
      body = this.parseTerm()?.tex ?? '';
    } else {
      body = this.with([(p) => p.isSeq(['with', 'respect', 'to'])], false, () => this.parseSeqTex());
      if (this.eat('with', 'respect', 'to')) v = this.atomTex(false);
      else {
        this.warn('Missing "with respect to"; used x.');
        v = 'x';
      }
    }
    return { tex: `\\frac{d}{d${v}}\\left(${body}\\right)`, kind: 'other' };
  }

  /** "d y by d x", "d squared y by d x squared" and "d by d x". */
  derivPattern(): Node | null {
    const byAt = (off: number) =>
      this.w(off) === 'by' || (this.w(off) === 'over' && !this.stopAt(off)) || this.sym(off) === '/';
    if (this.w(1) === 'squared') {
      const y = this.letterAt(2);
      if (y && byAt(2 + y.len) && this.w(3 + y.len) === 'd') {
        const x = this.letterAt(4 + y.len);
        if (x && this.w(4 + y.len + x.len) === 'squared') {
          this.i += 5 + y.len + x.len;
          return { tex: `\\frac{d^{2}${y.tex}}{d${x.tex}^{2}}`, kind: 'other' };
        }
      }
    }
    const y = this.letterAt(1);
    if (y && byAt(1 + y.len) && this.w(2 + y.len) === 'd') {
      const x = this.letterAt(3 + y.len);
      if (x) {
        this.i += 3 + y.len + x.len;
        return { tex: `\\frac{d${y.tex}}{d${x.tex}}`, kind: 'other' };
      }
    }
    if (byAt(1) && this.w(2) === 'd') {
      const x = this.letterAt(3);
      if (x) {
        this.i += 3 + x.len;
        const head = `\\frac{d}{d${x.tex}}`;
        if (this.eat('of') || this.isOpener() || this.sym() === '(') {
          const a = this.atom(true);
          if (a) return { tex: `${head}\\left(${bareInner(a)}\\right)`, kind: 'other' };
        }
        return { tex: head, kind: 'other' };
      }
    }
    return null;
  }

  fraction(): Node {
    this.eat('of');
    const endF: Stop = (p) => p.isSeq(['end', 'fraction']);
    const num = this.with([(p) => p.isSeq(['over']) || p.sym() === '/', endF], false, () => this.parseSeqTex());
    let den = '';
    if (this.eat('over') || this.eatSym('/')) den = this.with([endF], false, () => this.parseSeqTex());
    else this.warn('Missing "over" in the fraction.');
    if (!this.eat('end', 'fraction')) this.warn('Missing "end fraction".');
    return { tex: `\\frac{${num}}{${den}}`, kind: 'other' };
  }
}

/** Turn spoken maths into LaTeX. The same input always gives the same output. */
export function spokenMathToLatex(spoken: string): { latex: string; warnings: string[] } {
  const p = new Parser(lex(spoken));
  const latex = p.parseSeqTex().trim();
  return { latex, warnings: p.warnings };
}
