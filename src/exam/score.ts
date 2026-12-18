// Automatic scoring of multiple choice questions that have an answer key.
// Written answers are never scored: a teacher marks them.
import { matchChoice, optionLetter } from '../lib/options';
import type { Part } from '../store/session';
import { questionKind, type Exam } from './types';

export interface McqMark {
  id: string;
  /** Question number, from 1. */
  n: number;
  /** Letter the student chose, or null when not answered (or the choice is not clear). */
  chosen: string | null;
  correct: string;
  right: boolean;
}

export interface McqScore {
  right: number;
  /** Number of scored questions (multiple choice with an answer key). */
  total: number;
  items: McqMark[];
}

/**
 * The option letter in the final answer to a multiple choice question.
 * A spoken or clicked choice is saved as "(C) Mars". A typed answer is the student's words: "Option C", "c", "Mars".
 */
export function chosenLetter(parts: Part[], options: string[], spoken?: (string | undefined)[]): string | null {
  const last = parts.filter((p) => p.status === 'done').at(-1);
  if (!last) return null;
  const saved = /^\(([A-Z])\)/.exec(last.plain);
  if (saved) return saved[1];
  for (const text of [last.plain, last.raw]) {
    const c = text ? matchChoice(text, options, spoken) : null;
    if (c && 'index' in c) return optionLetter(c.index);
  }
  return null;
}

/** Score the multiple choice questions that have an answer key. Null when the exam has none. Pure; tested. */
export function scoreMcq(exam: Exam, answers: Record<string, Part[]>): McqScore | null {
  const items: McqMark[] = [];
  exam.questions.forEach((q, i) => {
    if (questionKind(q) !== 'mcq' || !q.options || !q.answer) return;
    const chosen = chosenLetter(answers[q.id] ?? [], q.options, q.spokenOptions);
    items.push({ id: q.id, n: i + 1, chosen, correct: q.answer, right: chosen === q.answer });
  });
  if (!items.length) return null;
  return { right: items.filter((m) => m.right).length, total: items.length, items };
}
