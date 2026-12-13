import { describe, expect, it } from 'vitest';
import { fromLocalInput, scheduleState, toLocalInput } from './schedule';

describe('scheduleState', () => {
  const start = 1_000_000;
  const end = 2_000_000;
  it('is open with no schedule', () => expect(scheduleState({}, 5)).toEqual({ open: true }));
  it('is closed before the start', () => expect(scheduleState({ start }, start - 1)).toEqual({ open: false, why: 'before', start }));
  it('opens at the exact start time', () => expect(scheduleState({ start, end }, start)).toEqual({ open: true }));
  it('is closed at and after the end', () => expect(scheduleState({ start, end }, end)).toEqual({ open: false, why: 'after', end }));
});

describe('datetime-local values', () => {
  it('round-trips local time to the minute', () => {
    const t = new Date(2026, 11, 13, 9, 30).getTime();
    expect(toLocalInput(t)).toBe('2026-12-13T09:30');
    expect(fromLocalInput('2026-12-13T09:30')).toBe(t);
    expect(fromLocalInput('')).toBeUndefined();
    expect(toLocalInput(undefined)).toBe('');
  });
});
