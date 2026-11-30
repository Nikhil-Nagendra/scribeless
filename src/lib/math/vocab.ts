// Word lists for spoken maths. All keys are lower case.

const smap = (o: Record<string, string>) => new Map(Object.entries(o));
const nmap = (o: Record<string, number>) => new Map(Object.entries(o));

export const ONES = nmap({
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
});
export const TEENS = nmap({
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
  sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
});
export const TENS = nmap({
  twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
});
export const SCALES = nmap({ thousand: 1e3, million: 1e6, billion: 1e9 });

export const ORDINALS = smap({
  first: '1', second: '2', third: '3', fourth: '4', fifth: '5',
  sixth: '6', seventh: '7', eighth: '8', ninth: '9', tenth: '10',
});

/** Words after a number that make a fraction, for example "two thirds". */
export const FRACTION_WORDS = nmap({ half: 2, halves: 2, third: 3, thirds: 3, quarter: 4, quarters: 4 });

/** Spoken Greek name to the canonical name. */
export const GREEK = smap({
  alpha: 'alpha', beta: 'beta', gamma: 'gamma', delta: 'delta', epsilon: 'epsilon',
  zeta: 'zeta', eta: 'eta', theta: 'theta', iota: 'iota', kappa: 'kappa',
  lambda: 'lambda', lamda: 'lambda', mu: 'mu', nu: 'nu', xi: 'xi', pi: 'pi', pie: 'pi',
  rho: 'rho', sigma: 'sigma', tau: 'tau', upsilon: 'upsilon', phi: 'phi', chi: 'chi',
  psi: 'psi', omega: 'omega',
});

/** Capital Greek. Some capitals look like Latin letters, so they use the Latin letter. */
export const GREEK_CAPITAL = smap({
  alpha: 'A', beta: 'B', gamma: '\\Gamma', delta: '\\Delta', epsilon: 'E', zeta: 'Z',
  eta: 'H', theta: '\\Theta', iota: 'I', kappa: 'K', lambda: '\\Lambda', mu: 'M', nu: 'N',
  xi: '\\Xi', pi: '\\Pi', rho: 'P', sigma: '\\Sigma', tau: 'T', upsilon: '\\Upsilon',
  phi: '\\Phi', chi: 'X', psi: '\\Psi', omega: '\\Omega',
});

export const LETTER_ALIASES = smap({ ex: 'x', why: 'y', zed: 'z', zee: 'z' });

export const FUNCTIONS = smap({
  sin: '\\sin', sine: '\\sin', cos: '\\cos', cosine: '\\cos', tan: '\\tan', tangent: '\\tan',
  sec: '\\sec', secant: '\\sec', cosec: '\\csc', cosecant: '\\csc', csc: '\\csc',
  cot: '\\cot', cotangent: '\\cot', log: '\\log', logarithm: '\\log', ln: '\\ln',
  exp: '\\exp', sinh: '\\sinh', cosh: '\\cosh', tanh: '\\tanh',
});

export const CAPITAL_WORDS = new Set(['capital', 'big', 'uppercase']);

export const CONSTANTS = smap({
  infinity: '\\infty', therefore: '\\therefore', because: '\\because', forall: '\\forall',
});

/** "the" is a filler word before these words. */
export const AFTER_THE = new Set([
  'square', 'cube', 'root', 'sqrt', 'integral', 'sum', 'summation', 'product', 'limit',
  'derivative', 'absolute', 'modulus', 'fraction', 'natural', 'log', 'logarithm', 'vector',
  ...ORDINALS.keys(),
]);

/** Operator and link words. They never start a new factor. */
export const NON_PRIMARY = new Set([
  'plus', 'minus', 'times', 'multiplied', 'multiply', 'divided', 'divide', 'over', 'all',
  'dot', 'mod', 'modulo', 'equals', 'equal', 'is', 'not', 'less', 'greater', 'approximately',
  'implies', 'if', 'element', 'member', 'belongs', 'does', 'comma', 'squared', 'cubed', 'to',
  'raised', 'sub', 'subscript', 'factorial', 'percent', 'per', 'degrees', 'degree', 'inverse',
  'prime', 'bar', 'hat', 'of', 'from', 'with', 'as', 'approaches', 'approaching', 'tends',
  'tending', 'goes', 'end', 'by', 'in', 'negative', 'th', 'base',
]);

const OTHER_KNOWN = new Set([
  'hundred', 'point', 'square', 'cube', 'root', 'sqrt', 'absolute', 'value', 'modulus',
  'natural', 'integral', 'integrate', 'sum', 'summation', 'product', 'limit', 'lim',
  'derivative', 'fraction', 'frac', 'vector', 'for', 'there', 'exists', 'exist', 'the',
  'open', 'close', 'left', 'right', 'bracket', 'brackets', 'paren', 'parens', 'parenthesis',
  'parentheses', 'curly', 'brace', 'braces', 'upper', 'case',
]);

const KNOWN_MAPS: { has(k: string): boolean }[] = [
  ONES, TEENS, TENS, SCALES, ORDINALS, FRACTION_WORDS, GREEK, LETTER_ALIASES, FUNCTIONS,
  CAPITAL_WORDS, CONSTANTS, NON_PRIMARY, OTHER_KNOWN,
];

/** Return true when the word has a meaning in spoken maths. */
export function isKnownWord(w: string): boolean {
  return KNOWN_MAPS.some((m) => m.has(w));
}
