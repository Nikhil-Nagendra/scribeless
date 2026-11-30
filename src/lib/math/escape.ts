// Escape prose so that LaTeX shows it as plain text.

const TEXT_ESCAPES = new Map<string, string>([
  ['\\', '\\textbackslash{}'],
  ['{', '\\{'],
  ['}', '\\}'],
  ['$', '\\$'],
  ['&', '\\&'],
  ['#', '\\#'],
  ['^', '\\textasciicircum{}'],
  ['_', '\\_'],
  ['%', '\\%'],
  ['~', '\\textasciitilde{}'],
]);

/** Escape the LaTeX special characters in prose. Other characters stay the same. */
export function escapeLatexText(s: string): string {
  let out = '';
  for (const c of s) out += TEXT_ESCAPES.get(c) ?? c;
  return out;
}
