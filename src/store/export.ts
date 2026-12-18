// Answer sheet export. Makes LaTeX, HTML and an audit file.
import katex from 'katex';
import { escapeLatexText } from '../lib/math';
import type { Session } from './session';
import { scoreMcq } from '../exam/score';
import { allowedMinutes, deadline, ruleText, sessionTime } from '../exam/time';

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

function questionLatex(text: string) {
  return text
    .split(/(\$[^$]+\$)/g)
    .map((seg) => (seg.startsWith('$') && seg.endsWith('$') && seg.length > 2 ? seg : escapeLatexText(seg)))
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
    lines.push(parts.length ? parts.map((p) => p.latex).join('\n\n') : '\\textit{No answer.}');
    lines.push('');
  });
  lines.push('\\end{document}');
  return lines.join('\n');
}

const localTime = (t: number) => new Date(t).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

/** Minutes from start to finish, or null when the exam has not finished. */
const usedMinutes = (s: Session) => (s.finishedAt ? Math.max(0, Math.round((s.finishedAt - s.startedAt) / 60000)) : null);

function timeUsed(s: Session) {
  const min = usedMinutes(s);
  return min === null ? '-' : `${min} min of ${allowedMinutes(sessionTime(s))} min`;
}

/** The time rule and the time used, for the audit file. Pure; tested. */
export function timeSummary(s: Session) {
  const t = sessionTime(s);
  return {
    setMinutes: t.durationMinutes,
    compensatoryMinutes: t.extraMinutes,
    compensatoryRule: ruleText(t),
    allowedMinutes: allowedMinutes(t),
    deadline: fmtTime(deadline(s)),
    usedMinutes: usedMinutes(s),
  };
}

const answeredCount = (s: Session) => s.exam.questions.filter((q) => (s.answers[q.id] ?? []).some((p) => p.status === 'done')).length;

const SHEET_CSS = `
*{box-sizing:border-box}
body{font:16px/1.6 "Noto Sans","Segoe UI",system-ui,sans-serif;color:#111;max-width:48rem;margin:2rem auto;padding:0 1.25rem}
header{border-bottom:2px solid #111;padding-bottom:.75rem;margin-bottom:1.25rem}
h1{font-size:1.5rem;margin:0 0 .75rem}
.meta{display:grid;grid-template-columns:max-content 1fr max-content 1fr;gap:.25rem 1rem;margin:0;font-size:.95rem}
.meta dt{color:#555}.meta dd{margin:0;font-weight:600}
.q{border:1px solid #ccc;border-radius:8px;padding:.9rem 1.1rem;margin:0 0 1rem;break-inside:avoid}
.qhead{display:flex;justify-content:space-between;align-items:baseline;margin:0 0 .4rem}
.qhead h2{font-size:1.05rem;margin:0}
.marks{font-size:.85rem;color:#555}
.qtext{margin:0 0 .5rem;color:#333}
.opts{margin:0 0 .5rem;padding-left:1.25rem;color:#333;font-size:.95rem}
.alabel{font-size:.8rem;text-transform:uppercase;letter-spacing:.05em;color:#555;margin:.6rem 0 .2rem}
.ans{margin:0 0 .4rem;white-space:pre-line}
.none{color:#a00;font-weight:600;margin:0}
.mark{font-size:.9rem;margin:.2rem 0 0}.mark.right{color:#065f2c}.mark.wrong{color:#a00}
.part{display:flex;gap:.75rem;align-items:center;flex-wrap:wrap;margin:0 0 .5rem}
.part p{flex:1 1 20rem}
audio{height:2rem}
footer{border-top:1px solid #ccc;margin-top:1.5rem;padding-top:.5rem;font-size:.8rem;color:#555}
math{font-size:1.1em}
@media print{body{margin:0;max-width:none}.q{border-color:#999}audio{display:none}@page{margin:1.6cm}}
`;

function partHtml(p: Session['answers'][string][number]) {
  return p.pieces.map((pc) => (pc.kind === 'text' ? esc(pc.text) : renderMath(pc.latex, pc.display, 'mathml'))).join(' ');
}

/**
 * The answer sheet as one page. Clean for print and "Save as PDF".
 * audio: part id -> file path. When given (the review page), each part gets a player.
 */
function sheetHtml(s: Session, audio?: Record<string, string>): string {
  const score = scoreMcq(s.exam, s.answers);
  const marked = new Map(score?.items.map((m) => [m.id, m]));
  const body = s.exam.questions
    .map((q, i) => {
      const parts = (s.answers[q.id] ?? []).filter((p) => p.status === 'done');
      const opts = q.options?.length ? `<ol class="opts" type="A">${q.options.map((o) => `<li>${renderQuestionHtml(o, 'mathml')}</li>`).join('')}</ol>` : '';
      const ans = parts.length
        ? parts
            .map((p) => {
              const src = audio?.[p.id];
              return src
                ? `<div class="part"><p class="ans">${partHtml(p)}</p><audio controls preload="none" src="${esc(src)}"></audio></div>`
                : `<p class="ans">${partHtml(p)}</p>`;
            })
            .join('\n')
        : '<p class="none">Not answered</p>';
      const marks = q.marks !== undefined ? `<span class="marks">${q.marks} ${q.marks === 1 ? 'mark' : 'marks'}</span>` : '';
      const m = marked.get(q.id);
      const mark = m ? `<p class="mark ${m.right ? 'right' : 'wrong'}">${m.right ? 'Right' : m.chosen ? 'Wrong' : 'Not answered'}. Correct answer: ${m.correct}.</p>` : '';
      return `<section class="q"><div class="qhead"><h2>Question ${i + 1}</h2>${marks}</div><p class="qtext">${renderQuestionHtml(q.text, 'mathml')}</p>${opts}<p class="alabel">Answer</p>${ans}${mark}</section>`;
    })
    .join('\n');
  const title = `${esc(s.exam.title)} · ${esc(s.student.name || 'Candidate')}`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}${audio ? ' · review' : ''}</title><style>${SHEET_CSS}</style></head><body>
<header><h1>${esc(s.exam.title)}</h1><dl class="meta">
<dt>Name</dt><dd>${esc(s.student.name || '-')}</dd><dt>Roll number</dt><dd>${esc(s.student.candidate || '-')}</dd>
<dt>Date</dt><dd>${new Date(s.startedAt).toLocaleDateString('en-IN', { dateStyle: 'long' })}</dd><dt>Answered</dt><dd>${answeredCount(s)} of ${s.exam.questions.length}</dd>
<dt>Started</dt><dd>${localTime(s.startedAt)}</dd><dt>Finished</dt><dd>${s.finishedAt ? localTime(s.finishedAt) : '-'}</dd>
<dt>Set time</dt><dd>${sessionTime(s).durationMinutes} min</dd><dt>Extra time</dt><dd>${sessionTime(s).extraMinutes} min (${esc(ruleText(sessionTime(s)))})</dd>
<dt>Total allowed</dt><dd>${allowedMinutes(sessionTime(s))} min</dd><dt>Time used</dt><dd>${timeUsed(s)}</dd>
<dt>Questions</dt><dd>${s.exam.questions.length}</dd>
${score ? `<dt>MCQ score</dt><dd>${score.right} / ${score.total}</dd>` : ''}
</dl></header>
${body}
<footer>Written by voice with Scribeless. The words are the candidate's own, written exactly as spoken, with no corrections. Maths was formatted by fixed rules. The audio of every answer and the audit log are kept with this sheet.</footer>
</body></html>`;
}

/** The answer sheet, ready to print or save as PDF. */
export function toHtml(s: Session): string {
  return sheetHtml(s);
}

/** The answer sheet with a player for each spoken part. audio: part id -> relative file path. */
export function toReviewHtml(s: Session, audio: Record<string, string>): string {
  return sheetHtml(s, audio);
}

/** Open the print dialog for the answer sheet. The student's browser offers "Save as PDF" there. */
export function printSheet(s: Session) {
  const f = document.createElement('iframe');
  f.setAttribute('aria-hidden', 'true');
  f.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0';
  f.srcdoc = toHtml(s);
  f.onload = () => {
    f.contentWindow?.focus();
    f.contentWindow?.print();
    setTimeout(() => f.remove(), 60000);
  };
  document.body.appendChild(f);
}

/** audio: part id -> file path in the exam folder. */
export function toAudit(s: Session, audio: Record<string, string> = {}): string {
  return JSON.stringify(
    {
      app: 'Scribeless',
      runId: s.runId ?? null,
      exam: { id: s.exam.id, title: s.exam.title },
      student: s.student,
      startedAt: fmtTime(s.startedAt),
      finishedAt: s.finishedAt ? fmtTime(s.finishedAt) : null,
      time: timeSummary(s),
      answers: Object.fromEntries(
        Object.entries(s.answers).map(([q, parts]) => [
          q,
          parts.map((p) => ({ id: p.id, at: fmtTime(p.at), mode: p.mode, status: p.status, transcript: p.raw, latex: p.latex, model: p.model, seconds: p.seconds, warnings: p.warnings, audio: audio[p.id] ?? null })),
        ]),
      ),
      // Multiple choice questions with an answer key, scored by the app. Null when the exam has none.
      score: scoreMcq(s.exam, s.answers),
      removedParts: Object.fromEntries(Object.entries(s.removed ?? {}).map(([q, parts]) => [q, parts.map((p) => ({ ...p, audio: audio[p.id] ?? null }))])),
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
