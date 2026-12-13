// Exam schedule set on the admin page. The student page opens the exam only inside this window.
// Saved on this device. Admin and student pages are not linked yet, so this is per computer.

export interface Schedule {
  /** Start time (ms). Missing: no start limit. */
  start?: number;
  /** End time (ms). Missing: no end limit. */
  end?: number;
}

const KEY = 'scribeless.schedule.v1';

export type ScheduleState = { open: true } | { open: false; why: 'before'; start: number } | { open: false; why: 'after'; end: number };

/** Is the exam open at this time? Pure; tested. */
export function scheduleState(s: Schedule, now: number): ScheduleState {
  if (s.start !== undefined && now < s.start) return { open: false, why: 'before', start: s.start };
  if (s.end !== undefined && now >= s.end) return { open: false, why: 'after', end: s.end };
  return { open: true };
}

/** For an <input type="datetime-local">: local time as "YYYY-MM-DDTHH:MM". Pure; tested. */
export function toLocalInput(t: number | undefined): string {
  if (t === undefined) return '';
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function fromLocalInput(v: string): number | undefined {
  if (!v) return undefined;
  const t = new Date(v).getTime();
  return Number.isFinite(t) ? t : undefined;
}

export function loadSchedule(): Schedule {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Schedule;
    return {
      start: typeof v.start === 'number' ? v.start : undefined,
      end: typeof v.end === 'number' ? v.end : undefined,
    };
  } catch {
    return {};
  }
}

export function saveSchedule(s: Schedule) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage blocked */
  }
}

/** A time to show and say, in the student's language where the browser knows it. */
export const fmtWhen = (t: number, lang = 'en') => new Date(t).toLocaleString(`${lang}-IN`, { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
