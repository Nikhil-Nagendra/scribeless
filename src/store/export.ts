// Answer sheet export. Makes LaTeX, HTML and an audit file.
import katex from 'katex';
import { escapeLatexText } from '../lib/math';
import type { Session } from './session';

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function renderMath(latex: string, display = false, output: 'htmlAndMathml' | 'mathml' = 'htmlAndMathml') {
  return katex.renderToString(latex, {
    displayMode: display,
    throwOnError: false,
    trust: false,
    strict: 'ignore',
    maxSize: 20,
    maxExpand: 500,
    output,
  });
}

/** Render question text. Maths is between $ signs. Other text is escaped. */
export function renderQuestionHtml(text: string, output: 'htmlAndMathml' | 'mathml' = 'htmlAndMathml') {
  return text
    .split(/(\$[^$]+\$)/g)
    .map((seg) => (seg.startsWith('$') && seg.endsWith('$') && seg.length > 2 ? renderMath(seg.slice(1, -1), false, output) : esc(seg)))
    .join('');
}

const fmtTime = (t: number) => new Date(t).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';

/**
 * TeX commands that read or write files, run programs, or change how TeX reads the rest of the file.
 * An exam file from outside (or a bug) could put one in the maths. The invigilator compiles the .tex,
 * so this is a security boundary.
 */
const UNSAFE_TEX =
  /\\(input|include|includeonly|InputIfFileExists|write|immediate|openin|openout|closein|closeout|read|readline|newread|newwrite|catcode|lccode|uccode|def|edef|gdef|xdef|let|futurelet|csname|endcsname|expandafter|noexpand|usepackage|RequirePackage|documentclass|special|newcommand|renewcommand|providecommand|newenvironment|renewenvironment|DeclareRobustCommand|directlua|luaexec|makeatletter|scantokens|detokenize|everyeof|everypar|jobname|outer|global|endinput|dump|batchmode|nonstopmode|errorstopmode|shipout|pdfprimitive|primitive)(?![A-Za-z@])/g;

/**
 * Make maths safe to compile. Unsafe commands are written out as visible text, not run.
 * "^^" is removed because TeX reads "^^5c" as a backslash. Pure; tested.
 */
export function safeTexMath(latex: string): string {
  return latex
    .replace(/\^\^/g, '^{}^')
    .replace(UNSAFE_TEX, (_m, name: string) => `\\backslash\\mathrm{${name}}`)
    // The filecontents environment writes a file. Other environments (pmatrix, cases) are safe.
    .replace(/\\(begin|end)\s*\{\s*filecontents\*?\s*\}/g, (_m, w: string) => `\\backslash\\mathrm{${w}\\ filecontents}`);
}

function questionLatex(text: string) {
  return text
    .split(/(\$[^$]+\$)/g)
    .map((seg) => (seg.startsWith('$') && seg.endsWith('$') && seg.length > 2 ? `$${safeTexMath(seg.slice(1, -1))}$` : escapeLatexText(seg)))
    .join('');
}

export function toLatex(s: Session): string {
  const lines = [
    '\\documentclass[12pt]{article}',
    '\\usepackage{amsmath,amssymb}',
    '\\usepackage[margin=2.5cm]{geometry}',
    '\\begin{document}',
    `\\section*{${escapeLatexText(s.exam.title)}}`,
    `Candidate: ${escapeLatexText(s.student.name || '-')} \\quad Number: ${escapeLatexText(s.student.candidate || '-')}\\\\`,
    `Started: ${fmtTime(s.startedAt)}${s.finishedAt ? ` \\quad Finished: ${fmtTime(s.finishedAt)}` : ''}\\\\`,
    'Written by voice with Scribeless. The words are the candidate\'s own, as transcribed. Maths was formatted by fixed rules.',
    '',
  ];
  s.exam.questions.forEach((q, i) => {
    lines.push(`\\subsection*{Question ${i + 1}${q.marks !== undefined ? ` (${q.marks} marks)` : ''}}`);
    lines.push(`\\textit{${questionLatex(q.text)}}`);
    lines.push('');
    const parts = (s.answers[q.id] ?? []).filter((p) => p.status === 'done');
    lines.push(parts.length ? parts.map((p) => safeTexMath(p.latex)).join('\n\n') : '\\textit{No answer.}');
    lines.push('');
  });
  lines.push('\\end{document}');
  return lines.join('\n');
}

export function toHtml(s: Session): string {
  const body = s.exam.questions
    .map((q, i) => {
      const parts = (s.answers[q.id] ?? []).filter((p) => p.status === 'done');
      const ans = parts.length
        ? parts
            .map(
              (p) =>
                `<p>${p.pieces
                  .map((pc) => (pc.kind === 'text' ? esc(pc.text) : renderMath(pc.latex, pc.display, 'mathml')))
                  .join(' ')}</p>`,
            )
            .join('\n')
        : '<p><em>No answer.</em></p>';
      return `<section><h2>Question ${i + 1}${q.marks !== undefined ? ` (${q.marks} marks)` : ''}</h2><p class="q">${renderQuestionHtml(q.text, 'mathml')}</p>${ans}</section>`;
    })
    .join('\n');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(s.exam.title)} - answer sheet</title>
<style>body{font:18px/1.6 Georgia,serif;max-width:46rem;margin:2rem auto;padding:0 1rem;color:#111}h1{font-size:1.6rem}h2{font-size:1.2rem;margin-top:2rem}.q{font-style:italic;color:#333}.meta{color:#444;font-size:.9rem}math{font-size:1.1em}</style></head><body>
<h1>${esc(s.exam.title)}</h1><p class="meta">Candidate: ${esc(s.student.name || '-')} &middot; Number: ${esc(s.student.candidate || '-')}<br>Started: ${fmtTime(s.startedAt)}${s.finishedAt ? ` &middot; Finished: ${fmtTime(s.finishedAt)}` : ''}<br>Written by voice with Scribeless. The words are the candidate's own, as transcribed. Maths was formatted by fixed rules.</p>
${body}</body></html>`;
}

export function toAudit(s: Session): string {
  return JSON.stringify(
    {
      app: 'Scribeless',
      exam: { id: s.exam.id, title: s.exam.title },
      student: s.student,
      startedAt: fmtTime(s.startedAt),
      finishedAt: s.finishedAt ? fmtTime(s.finishedAt) : null,
      answers: Object.fromEntries(
        Object.entries(s.answers).map(([q, parts]) => [
          q,
          parts.map((p) => ({ at: fmtTime(p.at), mode: p.mode, status: p.status, transcript: p.raw, latex: p.latex, model: p.model, seconds: p.seconds, warnings: p.warnings })),
        ]),
      ),
      removedParts: s.removed,
      log: s.log.map((l) => ({ ...l, t: fmtTime(l.t) })),
    },
    null,
    2,
  );
}

export function download(name: string, content: string | Blob, type = 'text/plain') {
  const blob = typeof content === 'string' ? new Blob([content], { type: `${type};charset=utf-8` }) : content;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
