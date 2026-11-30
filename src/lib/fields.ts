// Clean spoken answers for the candidate form (not for exam answers).
// Exam answers are never changed. These rules apply only to the name and the candidate number.

const DIGITS: Record<string, string> = {
  zero: '0', oh: '0', o: '0', nought: '0', one: '1', two: '2', to: '2', too: '2', three: '3', four: '4', for: '4',
  five: '5', six: '6', seven: '7', eight: '8', ate: '8', nine: '9',
};

/** "My name is Asha Rao." -> "Asha Rao" */
export function cleanName(raw: string): string {
  return raw
    .trim()
    .replace(/^(hi|hello)[,.]?\s+/i, '')
    .replace(/^(my name is|my name's|i am|i'm|this is|it is|it's|name)\s*[:,]?\s+/i, '')
    .replace(/[.,!?;:]+$/g, '')
    .trim()
    .slice(0, 80);
}

/** "My number is one two three, four A." -> "1234A". Letters become capitals. */
export function cleanCandidate(raw: string): string {
  const t = raw
    .toLowerCase()
    .replace(/^(my )?(candidate )?(number|id|roll number)( is)?\s*[:,]?\s*/i, '')
    .replace(/[.,!?;:]+/g, ' ');
  const out: string[] = [];
  for (const w of t.split(/[\s-]+/).filter(Boolean)) {
    if (w === 'double' || w === 'triple') {
      out.push(w);
      continue;
    }
    const prev = out[out.length - 1];
    const d = DIGITS[w] ?? (/^[a-z0-9]+$/.test(w) ? w.toUpperCase() : '');
    if (prev === 'double' || prev === 'triple') {
      out.pop();
      out.push(d.repeat(prev === 'double' ? 2 : 3));
    } else out.push(d);
  }
  return out.join('').replace(/^(DOUBLE|TRIPLE)$/, '').slice(0, 40);
}
