// Split a transcript into prose and maths, then format the maths.
// Prose is never changed. Only the marker words are removed.

import { escapeLatexText } from './escape';
import { spokenMathToLatex } from './parser';
import type { FormatResult, Mode, Piece } from './types';

interface Word {
  w: string;
  s: number;
  e: number;
}

const EDGE_PUNCT = /^[\s,.;:!?]+|[\s,.;:!?]+$/g;

function words(raw: string): Word[] {
  const out: Word[] = [];
  for (const m of raw.matchAll(/[A-Za-z]+/g)) {
    const s = m.index ?? 0;
    out.push({ w: m[0].toLowerCase(), s, e: s + m[0].length });
  }
  return out;
}

function mathPiece(spokenRaw: string, display: boolean, warnings: string[]): Piece | null {
  const spoken = spokenRaw.replace(EDGE_PUNCT, '');
  if (!spoken) {
    warnings.push('Empty maths section was removed.');
    return null;
  }
  const r = spokenMathToLatex(spoken);
  for (const w of r.warnings) if (!warnings.includes(w)) warnings.push(w);
  return { kind: 'math', spoken, latex: r.latex, display };
}

/** Find "math ... end math" and "equation ... end equation" in prose. */
function splitText(raw: string, warnings: string[]): Piece[] {
  const ws = words(raw);
  const pieces: Piece[] = [];
  // Only spaces and punctuation can be between two marker words.
  // Only spaces can be between two marker words. ("The end. Math is fun." stays prose.)
  const near = (a: Word, b: Word) => /^\s+$/.test(raw.slice(a.e, b.s));
  const isMarker = (w: string) => w === 'math' || w === 'maths' || w === 'equation';
  // Whisper often hears "end math" as "and math" or "in math". Accept these only as a closer.
  const isCloser = (w: string) => w === 'end' || w === 'and' || w === 'in' || w === 'stop';
  let cursor = 0;
  let k = 0;
  while (k < ws.length) {
    const cur = ws[k];
    if (!isMarker(cur.w)) {
      k++;
      continue;
    }
    const prev = k > 0 ? ws[k - 1] : undefined;
    if (prev && prev.w === 'end' && near(prev, cur) && prev.s >= cursor) {
      // An "end math" with no start. Remove it.
      if (prev.s > cursor) pieces.push({ kind: 'text', text: raw.slice(cursor, prev.s) });
      warnings.push(`"end ${cur.w}" found with no start marker; it was removed.`);
      cursor = cur.e;
      k++;
      continue;
    }
    const explicit = !!prev && (prev.w === 'begin' || prev.w === 'start') && near(prev, cur) && prev.s >= cursor;
    const start = explicit ? prev!.s : cur.s;
    const display = cur.w === 'equation';
    const kind = display ? 'equation' : 'math';
    let m = k + 1;
    while (m + 1 < ws.length && !(isCloser(ws[m].w) && isMarker(ws[m + 1].w) && near(ws[m], ws[m + 1]))) m++;
    const found = m + 1 < ws.length;
    if (!found && !explicit) {
      // A lone "math" or "equation" with no "end" marker is a prose word. Keep it.
      k++;
      continue;
    }
    let content: string;
    let after: number;
    if (found) {
      content = raw.slice(cur.e, ws[m].s);
      after = ws[m + 1].e;
      if ((ws[m + 1].w === 'equation') !== (cur.w === 'equation')) warnings.push(`"${cur.w}" was closed by "end ${ws[m + 1].w}".`);
    } else {
      content = raw.slice(cur.e);
      after = raw.length;
      warnings.push(`Missing "end ${kind}"; the maths runs to the end.`);
    }
    if (start > cursor) pieces.push({ kind: 'text', text: raw.slice(cursor, start) });
    const p = mathPiece(content, display, warnings);
    if (p) pieces.push(p);
    cursor = after;
    k = found ? m + 2 : ws.length;
  }
  // With no markers, the whole input is one text piece, even when it is empty.
  if (cursor < raw.length || (pieces.length === 0 && cursor === 0)) pieces.push({ kind: 'text', text: raw.slice(cursor) });
  return pieces;
}

/** Format one Whisper transcript. */
export function formatTranscript(raw: string, mode: Mode): FormatResult {
  const warnings: string[] = [];
  let pieces: Piece[];
  if (mode === 'math') {
    const p = raw.trim() ? mathPiece(raw, false, warnings) : null;
    pieces = p ? [p] : [];
  } else {
    pieces = splitText(raw, warnings);
  }
  let latex = '';
  let plain = '';
  for (const p of pieces) {
    if (p.kind === 'text') {
      latex += escapeLatexText(p.text);
      plain += p.text;
    } else {
      latex += p.display ? `\\[${p.latex}\\]` : `$${p.latex}$`;
      plain += `$${p.latex}$`;
    }
  }
  return { pieces, latex, plain, warnings };
}
