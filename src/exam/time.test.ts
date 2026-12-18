import { describe, expect, it } from 'vitest';
import { allowedMinutes, compensatoryMinutes, deadline, examTime, ruleText, sessionTime, timeLeft, DEFAULT_COMPENSATORY_PER_HOUR } from './time';
import { parseExam } from './types';
import { SAMPLE_EXAMS } from './sample';
import { newSession, type Session } from '../store/session';
import { timeSummary, toAudit, toHtml } from '../store/export';

describe('compensatory time: pro rata, whole minutes rounded up', () => {
  it.each([
    [20, 20, 7], [60, 20, 20], [180, 20, 60], [240, 20, 80], [10, 20, 4], [90, 20, 30], [45, 20, 15], [1, 20, 1],
    [30, 15, 8], [120, 0, 0], [180, 30, 90], [100, 20, 34],
  ])('%i min at %i min per hour -> +%i min', (dur, perHour, extra) => {
    expect(compensatoryMinutes(dur, perHour)).toBe(extra);
  });
  it('defaults to 20 minutes per hour', () => {
    expect(DEFAULT_COMPENSATORY_PER_HOUR).toBe(20);
    expect(examTime({ durationMinutes: 180 }, true)).toEqual({ durationMinutes: 180, perHour: 20, extraMinutes: 60 });
    expect(allowedMinutes(examTime({ durationMinutes: 180 }, true))).toBe(240);
  });
  it('uses the paper rule, and gives no extra time when switched off', () => {
    expect(examTime({ durationMinutes: 60, compensatoryMinutesPerHour: 30 }, true).extraMinutes).toBe(30);
    expect(examTime({ durationMinutes: 60, compensatoryMinutesPerHour: 30 }, false)).toEqual({ durationMinutes: 60, perHour: 0, extraMinutes: 0 });
    expect(ruleText(examTime({ durationMinutes: 60 }, true))).toBe('20 min per hour');
    expect(ruleText(examTime({ durationMinutes: 60 }, false))).toBe('off');
  });
});

describe('deadline and time left', () => {
  const gk = SAMPLE_EXAMS.find((e) => e.id === 'gk-mcq-10')!;
  it('is start + duration + extra; the 20-minute GK paper gets 27 minutes', () => {
    const s = newSession(gk, { name: '', candidate: '' });
    expect(s.time).toEqual({ durationMinutes: 20, perHour: 20, extraMinutes: 7 });
    expect(deadline(s) - s.startedAt).toBe(27 * 60000);
    expect(timeLeft(s, s.startedAt + 20 * 60000)).toBe(7 * 60000);
    expect(timeLeft(s, s.startedAt + 27 * 60000)).toBe(0);
  });
  it('has no extra time when the admin switched it off', () => {
    const s = newSession(gk, { name: '', candidate: '' }, false);
    expect(deadline(s) - s.startedAt).toBe(20 * 60000);
  });
  it('is fixed at the start: a later change to the paper does nothing', () => {
    const s = newSession(gk, { name: '', candidate: '' });
    const changed = { ...s, exam: { ...s.exam, durationMinutes: 90, compensatoryMinutesPerHour: 0 } };
    expect(deadline(changed) - s.startedAt).toBe(27 * 60000);
  });
  it('gives a session from before compensatory time no extra time', () => {
    const old = { startedAt: 1000, exam: { durationMinutes: 60 } };
    expect(sessionTime(old)).toEqual({ durationMinutes: 60, perHour: 0, extraMinutes: 0 });
    expect(deadline(old)).toBe(1000 + 60 * 60000);
  });
});

describe('parseExam: compensatoryMinutesPerHour', () => {
  const base = (v: unknown) => ({ title: 'T', questions: [{ text: 'Q' }], compensatoryMinutesPerHour: v });
  it('accepts 0 to 60 and keeps it', () => {
    expect(parseExam(base(20)).compensatoryMinutesPerHour).toBe(20);
    expect(parseExam(base(0)).compensatoryMinutesPerHour).toBe(0);
    expect(parseExam(base(12.5)).compensatoryMinutesPerHour).toBe(12.5);
    expect(parseExam({ title: 'T', questions: [{ text: 'Q' }] }).compensatoryMinutesPerHour).toBeUndefined();
  });
  it('rejects a negative, too big or non-number value', () => {
    for (const v of [-1, 61, 'lots', null, true, Number.NaN]) expect(() => parseExam(base(v)), String(v)).toThrow(/compensatoryMinutesPerHour/);
  });
});

describe('time in the exports', () => {
  const gk = SAMPLE_EXAMS.find((e) => e.id === 'gk-mcq-10')!;
  const finished = (): Session => {
    const s = newSession(gk, { name: 'A', candidate: '1' });
    return { ...s, finishedAt: s.startedAt + 25 * 60000 };
  };
  it('puts set time, extra time, rule, total and time used in the audit', () => {
    const a = JSON.parse(toAudit(finished()));
    expect(a.time).toMatchObject({ setMinutes: 20, compensatoryMinutes: 7, compensatoryRule: '20 min per hour', allowedMinutes: 27, usedMinutes: 25 });
    expect(a.time.deadline).toMatch(/UTC$/);
  });
  it('has no time used before the exam finishes', () => {
    expect(timeSummary(newSession(gk, { name: '', candidate: '' })).usedMinutes).toBeNull();
  });
  it('shows them on the answer sheet', () => {
    const html = toHtml(finished());
    expect(html).toContain('<dt>Set time</dt><dd>20 min</dd>');
    expect(html).toContain('<dt>Extra time</dt><dd>7 min (20 min per hour)</dd>');
    expect(html).toContain('<dt>Total allowed</dt><dd>27 min</dd>');
    expect(html).toContain('<dt>Time used</dt><dd>25 min of 27 min</dd>');
  });
});
