// The paper the admin chose. Saved on this device, so the student page opens with it.
import { SAMPLE_EXAMS } from './sample';
import { parseExam, type Exam } from './types';

const KEY = 'scribeless.exam.v1';

export const DEFAULT_EXAM: Exam = SAMPLE_EXAMS.find((e) => e.id === 'quick-demo') ?? SAMPLE_EXAMS[0];

/** A demo paper is saved by its id. A teacher's file is saved whole. */
export function examToSaved(e: Exam): string {
  return JSON.stringify(SAMPLE_EXAMS.includes(e) ? { id: e.id } : { exam: e });
}

/** Read a saved choice. Anything that is not a valid paper gives the quick demo. Pure; tested. */
export function examFromSaved(raw: string | null): Exam {
  if (!raw) return DEFAULT_EXAM;
  try {
    const v = JSON.parse(raw) as { id?: string; exam?: unknown };
    if (v.id) return SAMPLE_EXAMS.find((e) => e.id === v.id) ?? DEFAULT_EXAM;
    if (v.exam) return parseExam(v.exam);
  } catch {
    /* use the default */
  }
  return DEFAULT_EXAM;
}

export function loadSelectedExam(): Exam {
  try {
    return examFromSaved(localStorage.getItem(KEY));
  } catch {
    return DEFAULT_EXAM;
  }
}

export function saveSelectedExam(e: Exam) {
  try {
    localStorage.setItem(KEY, examToSaved(e));
  } catch {
    /* storage is full or blocked; the choice lasts until the page closes */
  }
}
