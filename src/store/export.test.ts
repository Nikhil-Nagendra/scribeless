import { describe, expect, it } from 'vitest';
import { safeTexMath, toAudit, toHtml, toLatex } from './export';
import { newSession, saveSession, type Part, type Session } from './session';
import type { Exam } from '../exam/types';

const exam = (text: string, title = 'Test paper'): Exam => ({ id: 'e1', title, questions: [{ id: 'q1', type: 'written', text }] }) as unknown as Exam;

function part(latex: string, pieces: Part['pieces'], raw = 'raw words'): Part {
  return { id: 'p1', at: 0, mode: 'text', status: 'done', raw, pieces, plain: raw, latex, warnings: [], audioKey: 'a', seconds: 1, sttMs: 1, model: 'm' };
}

function session(q: string, answer?: Part, student = { name: 'Asha', candidate: '42' }, title?: string): Session {
  const s = newSession(exam(q, title), student);
  if (answer) s.answers.q1 = [answer];
  return s;
}

describe('safeTexMath', () => {
  it.each([
    ['\\input{/etc/passwd}', '\\backslash\\mathrm{input}{/etc/passwd}'],
    ['\\immediate\\write18{rm -rf ~}', '\\backslash\\mathrm{immediate}\\backslash\\mathrm{write}18{rm -rf ~}'],
    ['\\def\\x{1}', '\\backslash\\mathrm{def}\\x{1}'],
    ['\\catcode`\\@=11', '\\backslash\\mathrm{catcode}`\\@=11'],
    ['\\csname input\\endcsname', '\\backslash\\mathrm{csname} input\\backslash\\mathrm{endcsname}'],
  ])('writes %j out as text', (input, out) => {
    expect(safeTexMath(input)).toBe(out);
  });

  it('removes the ^^ trick that hides a backslash', () => {
    expect(safeTexMath('^^5cinput{x}')).not.toContain('^^');
  });

  it('blocks the filecontents environment', () => {
    expect(safeTexMath('\\begin{filecontents*}{x.tex}')).not.toMatch(/\\begin\{filecontents/);
  });

  it.each([
    'x^{2}+2x=5',
    '\\frac{a+b}{c}',
    '\\sqrt{b^{2}-4ac}',
    '\\int_{0}^{1} x^{2} \\,dx',
    '\\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}',
    '\\lim_{x \\to 0} \\frac{\\sin x}{x}',
    '\\left( x \\right) \\leq \\infty',
    '\\inputvalue',
  ])('leaves normal maths %j unchanged', (t) => {
    expect(safeTexMath(t)).toBe(t);
  });
});

describe('toLatex', () => {
  it('makes unsafe maths in a question file harmless', () => {
    const tex = toLatex(session('Solve $\\input{secret} x^2$ now'));
    expect(tex).not.toMatch(/\\input\{/);
    expect(tex).toContain('x^2');
  });
  it('makes unsafe maths in an answer harmless', () => {
    const tex = toLatex(session('Q', part('$\\write18{ls}$', [])));
    expect(tex).not.toMatch(/\\write18/);
  });
  it('escapes the name and the title', () => {
    const tex = toLatex(session('Q', undefined, { name: '\\input{x} & co', candidate: '#1' }, 'Paper_1 \\def'));
    expect(tex).not.toMatch(/\\input\{x\}/);
    expect(tex).toContain('\\&');
    expect(tex).toContain('\\#1');
    expect(tex).toContain('Paper\\_1 \\textbackslash{}def');
  });
});

describe('toHtml', () => {
  const evil = '<img src=x onerror=alert(1)>';
  it('escapes the name, the title, questions and answers', () => {
    const html = toHtml(session(`Q ${evil}`, part('', [{ kind: 'text', text: evil }]), { name: evil, candidate: `"${evil}` }, evil));
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });
  it('does not let maths run HTML or links', () => {
    const html = toHtml(session('$\\href{javascript:alert(1)}{x}$ $\\htmlId{a}{b}$'));
    // KaTeX (trust: false) shows the command as red text. It makes no link and no id.
    expect(html).not.toMatch(/<a\s|href=|id="a"/);
  });
});

describe('toAudit', () => {
  it('keeps the exact words heard', () => {
    const a = JSON.parse(toAudit(session('Q', part('x', [], 'मेरा नाम सागर है'))));
    expect(a.answers.q1[0].transcript).toBe('मेरा नाम सागर है');
  });
});

describe('saveSession', () => {
  it('reports a full or blocked storage, so the app can warn the helper', () => {
    const full = {
      setItem() {
        throw new DOMException('quota', 'QuotaExceededError');
      },
      removeItem() {},
    };
    const quiet = console.error;
    console.error = () => undefined;
    try {
      expect(saveSession(session('Q'), full)).toBe(false);
    } finally {
      console.error = quiet;
    }
  });
  it('reports success', () => {
    const m = new Map<string, string>();
    const store = { setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
    expect(saveSession(session('Q'), store)).toBe(true);
    expect(m.size).toBe(1);
    expect(saveSession(null, store)).toBe(true);
    expect(m.size).toBe(0);
  });
});
