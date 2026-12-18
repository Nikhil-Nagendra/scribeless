// Exam time, with compensatory time for candidates with benchmark disabilities.
// Government of India guidelines for candidates who use a scribe: at least 20 minutes extra
// for every hour of the exam. For any length the extra time is pro rata, in whole minutes, rounded up.
import type { Exam } from './types';

/** Extra minutes for each hour of the exam, when the paper does not set its own rule. */
export const DEFAULT_COMPENSATORY_PER_HOUR = 20;

/** The time rule of one exam session. Saved with the session when it starts, so a later change does nothing. */
export interface ExamTime {
  /** The paper's own time. */
  durationMinutes: number;
  /** The rule: extra minutes for each hour. 0 when compensatory time is off. */
  perHour: number;
  /** Extra minutes for this paper: ceil(duration × perHour / 60). */
  extraMinutes: number;
}

/** Extra minutes for an exam of this length: ceil(duration × perHour / 60). Pure; tested. */
export function compensatoryMinutes(durationMinutes: number, perHour: number): number {
  if (!(perHour > 0) || !(durationMinutes > 0)) return 0;
  // Round first, so float error (20 × 0.1 …) never adds a minute.
  return Math.ceil(Math.round(((durationMinutes * perHour) / 60) * 1e6) / 1e6);
}

/** The time rule for this exam. on: the admin's switch for compensatory time. */
export function examTime(exam: Pick<Exam, 'durationMinutes' | 'compensatoryMinutesPerHour'>, on: boolean): ExamTime {
  const perHour = on ? (exam.compensatoryMinutesPerHour ?? DEFAULT_COMPENSATORY_PER_HOUR) : 0;
  return { durationMinutes: exam.durationMinutes, perHour, extraMinutes: compensatoryMinutes(exam.durationMinutes, perHour) };
}

/** Total minutes allowed: the paper's time plus the extra time. */
export const allowedMinutes = (t: ExamTime) => t.durationMinutes + t.extraMinutes;

type Timed = { startedAt: number; exam: Pick<Exam, 'durationMinutes'>; time?: ExamTime };

/** The session's time rule. A session from before compensatory time has none: no extra time. */
export function sessionTime(s: Timed): ExamTime {
  return s.time ?? { durationMinutes: s.exam.durationMinutes, perHour: 0, extraMinutes: 0 };
}

/** When the exam ends (ms): start + duration + extra time. */
export const deadline = (s: Timed) => s.startedAt + allowedMinutes(sessionTime(s)) * 60000;

/** Milliseconds left until the deadline. Negative after it. */
export const timeLeft = (s: Timed, now: number) => deadline(s) - now;

/** The rule in words, for the audit and the answer sheet: "20 min per hour", or "off". */
export const ruleText = (t: ExamTime) => (t.perHour > 0 ? `${t.perHour} min per hour` : 'off');
