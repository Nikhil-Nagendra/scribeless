import katex from 'katex';
import { describe, expect, it } from 'vitest';
import {
  MATH_RULES,
  escapeLatexText,
  formatTranscript,
  latexToSpeech,
  spokenMathToLatex,
} from './index';


// Every LaTeX string that the tests make goes here. A final test parses each one with KaTeX.
const produced = new Set<string>();
const check = (s: string) => {
  const r = spokenMathToLatex(s);
  produced.add(r.latex);
  return r;
};

// [spoken, expected LaTeX]
const CASES: [string, string][] = [
  // Numbers.
  ['three', '3'],
  ['twenty three', '23'],
  ['one hundred and twenty three', '123'],
  ['two thousand and five', '2005'],
  ['two million', '2000000'],
  ['nineteen', '19'],
  ['three point one four', '3.14'],
  ['zero point five', '0.5'],
  ['3.14', '3.14'],
  ['1,000', '1{,}000'],
  ['negative five', '-5'],
  ['minus five plus x', '-5+x'],
  ['two thirds', '\\frac{2}{3}'],
  ['one half', '\\frac{1}{2}'],
  ['2x', '2x'],
  ['Two x plus three.', '2x+3'],
  // Letters and Greek.
  ['why equals m ex plus c', 'y=mx+c'],
  ['zed squared', 'z^{2}'],
  ['capital a plus big b', 'A+B'],
  ['alpha plus beta', '\\alpha+\\beta'],
  ['theta', '\\theta'],
  ['capital delta x', '\\Delta x'],
  ['capital omega', '\\Omega'],
  ['pi r squared', '\\pi r^{2}'],
  ['π r²', '\\pi r^{2}'],
  ['lambda mu sigma', '\\lambda\\mu\\sigma'],
  // Operators.
  ['a plus b', 'a+b'],
  ['a minus b', 'a-b'],
  ['a times b', 'a \\times b'],
  ['a multiplied by b', 'a \\times b'],
  ['a dot b', 'a \\cdot b'],
  ['a divided by b', 'a \\div b'],
  ['a over b', '\\frac{a}{b}'],
  ['a plus b over c', 'a+\\frac{b}{c}'],
  ['a plus b all over c', '\\frac{a+b}{c}'],
  ['fraction a plus b over c end fraction', '\\frac{a+b}{c}'],
  ['fraction fraction a over b end fraction over c end fraction', '\\frac{\\frac{a}{b}}{c}'],
  ['1/2', '\\frac{1}{2}'],
  ['x equals 5', 'x=5'],
  ['x is equal to 5', 'x=5'],
  ['x not equal to 5', 'x \\neq 5'],
  ['x is less than 3', 'x<3'],
  ['x is greater than 3', 'x>3'],
  ['x is less than or equal to 3', 'x \\leq 3'],
  ['x greater than or equal to 3', 'x \\geq 3'],
  ['x equals plus or minus 3', 'x=\\pm 3'],
  ['a plus or minus b', 'a \\pm b'],
  ['x approximately equal to 2', 'x \\approx 2'],
  ['50 percent', '50\\%'],
  ['n factorial', 'n!'],
  ['x² + 2x = 5', 'x^{2}+2x=5'],
  ['x squared plus 2x equals 5', 'x^{2}+2x=5'],
  ['5 − 3', '5-3'],
  ['x <= 3', 'x \\leq 3'],
  // Powers.
  ['x cubed', 'x^{3}'],
  ['x to the power of n', 'x^{n}'],
  ['x to the n', 'x^{n}'],
  ['x raised to 3', 'x^{3}'],
  ['x to the power of n plus 1 end power', 'x^{n+1}'],
  ['x to the power of n plus 1', 'x^{n}+1'],
  ['e to the x', 'e^{x}'],
  ['e to the minus x', 'e^{-x}'],
  ['x to the fourth', 'x^{4}'],
  ['x to the 4th', 'x^{4}'],
  ['x to the power of open bracket n plus 1 close bracket', 'x^{n+1}'],
  ['e^x', 'e^{x}'],
  ['x^(n+1)', 'x^{n+1}'],
  ['x⁻¹', 'x^{-1}'],
  ['x squared squared', '{x^{2}}^{2}'],
  ['x-squared', 'x^{2}'],
  // Subscripts.
  ['x sub 1', 'x_{1}'],
  ['x subscript i', 'x_{i}'],
  ['a sub n plus 1', 'a_{n}+1'],
  ['a sub n plus 1 end sub', 'a_{n+1}'],
  ['x₁ + x₂', 'x_{1}+x_{2}'],
  ['x sub 1 squared', 'x_{1}^{2}'],
  // Roots.
  ['square root of x', '\\sqrt{x}'],
  ['the square root of 16', '\\sqrt{16}'],
  ['square root of x plus 1', '\\sqrt{x}+1'],
  ['square root of x plus 1 end root', '\\sqrt{x+1}'],
  ['square root of open bracket x plus 1 close bracket', '\\sqrt{x+1}'],
  ['cube root of 8', '\\sqrt[3]{8}'],
  ['nth root of x', '\\sqrt[n]{x}'],
  ['fourth root of x', '\\sqrt[4]{x}'],
  ['√2', '\\sqrt{2}'],
  // Brackets.
  ['open bracket x plus 1 close bracket squared', '(x+1)^{2}'],
  ['left paren a right paren', '(a)'],
  ['open square bracket a close square bracket', '[a]'],
  ['open curly bracket 1 comma 2 close curly bracket', '\\{1, 2\\}'],
  ['2(x+1)', '2(x+1)'],
  ['absolute value of x', '\\left|x\\right|'],
  ['absolute value of x minus 1 end absolute value', '\\left|x-1\\right|'],
  ['|x|', '\\left|x\\right|'],
  // Functions.
  ['sine x', '\\sin x'],
  ['sin of open bracket x close bracket', '\\sin\\left(x\\right)'],
  ['cosine theta', '\\cos \\theta'],
  ['tan x', '\\tan x'],
  ['sec x plus cosec x plus cot x', '\\sec x+\\csc x+\\cot x'],
  ['cos squared x plus sin squared x equals 1', '\\cos^{2} x+\\sin^{2} x=1'],
  ['sine inverse x', '\\sin^{-1} x'],
  ['inverse tan of x', '\\tan^{-1} x'],
  ['log base 2 of x', '\\log_{2} x'],
  ['natural log of x', '\\ln x'],
  ['ln x', '\\ln x'],
  ['exp x', '\\exp x'],
  ['sin 2x', '\\sin 2x'],
  ['f of x', 'f(x)'],
  ['g of f of x', 'g(f(x))'],
  ['f inverse of x', 'f^{-1}(x)'],
  ["f prime of x", "f'(x)"],
  ['f(x) = 3x + 1', 'f(x)=3x+1'],
  // Calculus and series.
  ['integral of x squared d x', '\\int x^{2} \\,dx'],
  ['integral x dx', '\\int x \\,dx'],
  ['integral from 0 to 1 of x d x', '\\int_{0}^{1} x \\,dx'],
  ['integral from a to b of f of x d x', '\\int_{a}^{b} f(x) \\,dx'],
  ['integral from 0 to infinity of e to the minus x d x', '\\int_{0}^{\\infty} e^{-x} \\,dx'],
  ['d y by d x', '\\frac{dy}{dx}'],
  ['d y over d x', '\\frac{dy}{dx}'],
  ['dy/dx', '\\frac{dy}{dx}'],
  ['d squared y by d x squared', '\\frac{d^{2}y}{dx^{2}}'],
  ['d by d x of x squared', '\\frac{d}{dx}\\left(x^{2}\\right)'],
  ['derivative of x squared with respect to x', '\\frac{d}{dx}\\left(x^{2}\\right)'],
  ['limit as x approaches 0 of sine x over x', '\\lim_{x \\to 0} \\frac{\\sin x}{x}'],
  ['limit as n tends to infinity of 1 over n', '\\lim_{n \\to \\infty} \\frac{1}{n}'],
  ['sum from i equals 1 to n of i', '\\sum_{i=1}^{n} i'],
  ['sum from i equals 1 to n of i squared', '\\sum_{i=1}^{n} i^{2}'],
  ['product from k equals 1 to n of k', '\\prod_{k=1}^{n} k'],
  ['90 degrees', '90^{\\circ}'],
  ['therefore x equals 2', '\\therefore x=2'],
  ['a implies b', 'a \\implies b'],
  ['for all x in capital R', '\\forall x \\in R'],
  ['there exists x', '\\exists x'],
  ['x element of capital A', 'x \\in A'],
  ['x is an element of capital A', 'x \\in A'],
  ['vector v', '\\vec{v}'],
  ['x bar', '\\bar{x}'],
  ['x hat', '\\hat{x}'],
  ['x comma y', 'x, y'],
  // Whisper mess.
  ['X squared, plus 2X. Equals 5.', 'x^{2}+2x=5'],
  ['Sine of X.', '\\sin x'],
  ['  x   plus   y  ', 'x+y'],
];

describe('spokenMathToLatex rules', () => {
  it.each(CASES)('%s', (spoken, latex) => {
    expect(check(spoken).latex).toBe(latex);
  });
});

describe('unknown words', () => {
  it('keeps an unknown word as text and warns', () => {
    const r = check('x plus banana');
    expect(r.latex).toBe('x+\\text{banana}');
    expect(r.warnings.length).toBe(1);
  });
  it('keeps original case of unknown words', () => {
    expect(check('Hello x').latex).toBe('\\text{Hello}\\ x');
  });
  it('escapes special characters in unknown words', () => {
    expect(check('x & y').latex).toBe('x\\ \\text{\\&}\\ y');
  });
  it('never drops a word', () => {
    const r = check('the cat sat on x');
    for (const w of ['the', 'cat', 'sat', 'on']) expect(r.latex).toContain(`\\text{${w}}`);
  });
  it('warns on a missing close bracket', () => {
    const r = check('open bracket x plus 1');
    expect(r.latex).toBe('(x+1)');
    expect(r.warnings.join(' ')).toMatch(/close bracket/);
  });
  it('warns on a missing differential', () => {
    expect(check('integral of x').warnings.join(' ')).toMatch(/d x/);
  });
  it('warns on a missing operand', () => {
    expect(check('x plus').warnings.length).toBeGreaterThan(0);
  });
  it('gives empty output for empty input', () => {
    expect(spokenMathToLatex('')).toEqual({ latex: '', warnings: [] });
  });
});

describe('formatTranscript text mode', () => {
  it('makes inline maths from markers', () => {
    const r = formatTranscript('The answer is math x squared end math, I think.', 'text');
    expect(r.pieces).toEqual([
      { kind: 'text', text: 'The answer is ' },
      { kind: 'math', spoken: 'x squared', latex: 'x^{2}', display: false },
      { kind: 'text', text: ', I think.' },
    ]);
    expect(r.plain).toBe('The answer is $x^{2}$, I think.');
    expect(r.latex).toBe('The answer is $x^{2}$, I think.');
    expect(r.warnings).toEqual([]);
  });
  it('accepts Whisper punctuation and capitals in markers', () => {
    const r = formatTranscript('So Math, x squared. End math. Done', 'text');
    expect(r.pieces[1]).toEqual({ kind: 'math', spoken: 'x squared', latex: 'x^{2}', display: false });
    expect(r.plain).toBe('So $x^{2}$. Done');
  });
  it('accepts begin math and start math', () => {
    expect(formatTranscript('A begin math a plus b end math B', 'text').plain).toBe('A $a+b$ B');
    expect(formatTranscript('A start math a plus b end math B', 'text').plain).toBe('A $a+b$ B');
  });
  it('makes display maths from equation markers', () => {
    const r = formatTranscript('Thus equation y equals m x plus c end equation.', 'text');
    expect(r.pieces[1]).toMatchObject({ kind: 'math', latex: 'y=mx+c', display: true });
    expect(r.latex).toBe('Thus \\[y=mx+c\\].');
  });
  it('runs maths to the end after "begin math" with no end, with a warning', () => {
    const r = formatTranscript('so begin math x plus 1', 'text');
    expect(r.pieces).toEqual([
      { kind: 'text', text: 'so ' },
      { kind: 'math', spoken: 'x plus 1', latex: 'x+1', display: false },
    ]);
    expect(r.warnings.join(' ')).toMatch(/end math/);
  });
  it('accepts Whisper variants of "end math"', () => {
    expect(formatTranscript('The answer is Math X = 2 and Math or Math X = 3 in Math.', 'text').plain).toBe('The answer is $x=2$ or $x=3$.');
    expect(formatTranscript('So maths y squared end maths.', 'text').plain).toBe('So $y^{2}$.');
  });
  it('keeps a lone prose "math" or "equation" unchanged', () => {
    for (const t of ['I like math.', 'Solve the equation by factoring.', 'The end. Math is fun.', 'so math x plus 1']) {
      expect(formatTranscript(t, 'text').pieces).toEqual([{ kind: 'text', text: t }]);
    }
  });
  it('handles two maths sections', () => {
    const r = formatTranscript('If math x end math then math y end math.', 'text');
    expect(r.plain).toBe('If $x$ then $y$.');
    expect(r.pieces.length).toBe(5);
  });
  it('escapes prose in the latex output only', () => {
    const r = formatTranscript('Costs $5 & 10% off_now #1 ~ ^ {x} \\', 'text');
    expect(r.plain).toBe('Costs $5 & 10% off_now #1 ~ ^ {x} \\');
    expect(r.latex).toBe(
      'Costs \\$5 \\& 10\\% off\\_now \\#1 \\textasciitilde{} \\textasciicircum{} \\{x\\} \\textbackslash{}',
    );
  });
  it('does not treat "mathematics" as a marker', () => {
    const s = 'I love mathematics.';
    expect(formatTranscript(s, 'text').pieces).toEqual([{ kind: 'text', text: s }]);
  });
  it('removes a stray end math with a warning', () => {
    const r = formatTranscript('Hello end math there', 'text');
    expect(r.plain).toBe('Hello  there');
    expect(r.warnings.length).toBe(1);
  });
  it('passes maths warnings through', () => {
    const r = formatTranscript('math x plus banana end math', 'text');
    expect(r.warnings.some((w) => w.includes('banana'))).toBe(true);
  });
});

describe('formatTranscript math mode', () => {
  it('treats the whole utterance as maths', () => {
    const r = formatTranscript('X squared plus one.', 'math');
    expect(r.pieces).toEqual([{ kind: 'math', spoken: 'X squared plus one', latex: 'x^{2}+1', display: false }]);
    expect(r.latex).toBe('$x^{2}+1$');
    expect(r.plain).toBe('$x^{2}+1$');
  });
  it('gives no pieces for empty input', () => {
    expect(formatTranscript('   ', 'math').pieces).toEqual([]);
  });
});

describe('prose is never changed', () => {
  const PROSE = [
    'The mitochondria is the powerhouse of the cell.',
    'I think, therefore I am!',
    "It's 3.14, roughly; isn't it?",
    'Plus, minus, times: all words stay the same.',
    'x squared plus two equals five',
    'Square root of sixteen is four.',
    '  leading and trailing spaces  ',
    'Unicode: café, naïve, π ≈ 3.14 — ok.',
    'Line one\nLine two\tTabbed',
    'Symbols $ & # ^ _ % ~ { } \\',
    'Mathematical methods and equations-free text.',
    '',
  ];
  it.each(PROSE)('keeps %j as one text piece', (s) => {
    const r = formatTranscript(s, 'text');
    expect(r.pieces).toEqual([{ kind: 'text', text: s }]);
    expect(r.plain).toBe(s);
    expect(r.warnings).toEqual([]);
  });
  it('holds for generated strings without markers', () => {
    // A fixed linear congruential generator. It gives the same strings on every run.
    let seed = 12345;
    const next = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed;
    };
    const vocab = ['x', 'plus', 'Squared', 'end', 'over', 'the', 'a', 'Begin', 'start', '.', ',', '!', '3.5', 'π', '$', '{', 'é', '  ', '\n'];
    for (let n = 0; n < 300; n++) {
      const len = next() % 12;
      let s = '';
      for (let k = 0; k < len; k++) s += vocab[next() % vocab.length] + (next() % 2 ? ' ' : '');
      const r = formatTranscript(s, 'text');
      expect(r.pieces).toEqual([{ kind: 'text', text: s }]);
    }
  });
});

describe('determinism', () => {
  it('gives the same output for the same input', () => {
    const inputs = CASES.map((c) => c[0]);
    const a = inputs.map((s) => JSON.stringify(spokenMathToLatex(s)));
    const b = inputs.map((s) => JSON.stringify(spokenMathToLatex(s)));
    expect(b).toEqual(a);
    const t = 'Say math x over y end math and equation a end equation';
    expect(JSON.stringify(formatTranscript(t, 'text'))).toBe(JSON.stringify(formatTranscript(t, 'text')));
  });
});

describe('latexToSpeech', () => {
  const SPEECH: [string, string][] = [
    ['\\frac{a+b}{c}', 'fraction a plus b over c end fraction'],
    ['x^{2}', 'x squared'],
    ['x^{3}', 'x cubed'],
    ['x^{n}', 'x to the power n'],
    ['x^{n+1}', 'x to the power n plus 1 end power'],
    ['\\sqrt{x}', 'square root of x'],
    ['\\sqrt{x+1}', 'square root of x plus 1 end root'],
    ['\\sqrt[3]{8}', 'cube root of 8'],
    ['\\sqrt[n]{x}', 'nth root of x'],
    ['\\int_{0}^{1} x \\,dx', 'integral from 0 to 1 of x d x'],
    ['\\int x^{2} \\,dx', 'integral of x squared d x'],
    ['\\sin\\left(x\\right)', 'sine of open bracket x close bracket'],
    ['\\sin^{-1} x', 'sine inverse of x'],
    ['\\log_{2} x', 'log base 2 of x'],
    ['x \\neq 5', 'x is not equal to 5'],
    ['x \\leq 3', 'x is less than or equal to 3'],
    ['\\alpha+\\Delta', 'alpha plus capital delta'],
    ['A+B', 'capital A plus capital B'],
    ['\\lim_{x \\to 0} f(x)', 'limit as x approaches 0 of f open bracket x close bracket'],
    ['\\sum_{i=1}^{n} i', 'sum from i equals 1 to n of i'],
    ['\\left|x\\right|', 'absolute value of x end absolute value'],
    ['90^{\\circ}', '90 degrees'],
    ['x_{1}', 'x sub 1'],
    ['a_{n+1}', 'a sub n plus 1 end sub'],
    ['\\text{banana}\\ x', 'banana x'],
    ['3.14 \\pm 1{,}000', '3.14 plus or minus 1,000'],
    ['\\vec{v} \\cdot \\hat{x}', 'vector v dot x hat'],
    ['\\therefore x \\in R', 'therefore x is an element of capital R'],
    ['n!+50\\%', 'n factorial plus 50 percent'],
  ];
  it.each(SPEECH)('%s', (latex, words) => {
    expect(latexToSpeech(latex)).toBe(words);
  });
});

describe('round trips: spoken -> latex -> speech -> latex', () => {
  const ROUND = [
    'x squared plus 2x equals 5',
    'fraction a plus b over c end fraction',
    'square root of x plus 1 end root',
    'integral from 0 to 1 of x d x',
    'sin of open bracket x close bracket',
    'x is not equal to 5',
    'sum from i equals 1 to n of i squared',
    'limit as x approaches 0 of 1 over x',
    'x to the power of n plus 1 end power',
    'a sub n plus 1 end sub',
    'log base 2 of x',
    'cos squared x plus sin squared x equals 1',
    'capital delta x approximately equal to 3.14',
    'absolute value of x minus 1 end absolute value',
    'd y by d x equals 2x',
    'cube root of 8 equals 2',
    'x element of capital A',
    'e to the minus x',
  ];
  it.each(ROUND)('%s', (spoken) => {
    const latex = check(spoken).latex;
    const words = latexToSpeech(latex);
    expect(check(words).latex).toBe(latex);
  });
});

describe('escapeLatexText', () => {
  it('escapes every special character', () => {
    expect(escapeLatexText('\\{}$&#^_%~')).toBe(
      '\\textbackslash{}\\{\\}\\$\\&\\#\\textasciicircum{}\\_\\%\\textasciitilde{}',
    );
  });
  it('leaves normal prose alone', () => {
    expect(escapeLatexText('Hello, world. 3 < 4!')).toBe('Hello, world. 3 < 4!');
  });
});

describe('MATH_RULES', () => {
  it('has a rule row for each main feature', () => {
    expect(MATH_RULES.length).toBeGreaterThan(40);
    for (const r of MATH_RULES) {
      expect(r.say.length).toBeGreaterThan(0);
      expect(r.writes.length).toBeGreaterThan(0);
    }
  });
});

describe('KaTeX parses all output', () => {
  it('parses every LaTeX string from the tests', () => {
    for (const [s] of CASES) produced.add(spokenMathToLatex(s).latex);
    const extra = [
      'x plus banana', 'open bracket x', 'close bracket x', 'integral of', 'square root of', 'fraction a over',
      'x to the', 'sine', 'f of', 'Hello & $ % # _ ~ ^ \\ x', 'x squared squared prime', 'open curly bracket x',
      'x sub 1 sub 2', 'vector', 'limit of x', 'sum of x', 'derivative of x', 'd', 'a over over b', '@',
    ];
    for (const s of extra) produced.add(spokenMathToLatex(s).latex);
    const t = formatTranscript('A $5 & 10% {fee} math x squared end math done', 'text');
    expect(t.latex.length).toBeGreaterThan(0);
    for (const latex of produced) {
      expect(() => katex.renderToString(latex, { throwOnError: true }), latex).not.toThrow();
    }
  });
});
