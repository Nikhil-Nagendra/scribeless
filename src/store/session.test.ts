import { describe, expect, it } from 'vitest';
import { isComeback, newSession, reviveSession, type Part } from './session';
import type { Exam } from '../exam/types';

const exam = { id: 'e', title: 'T', durationMinutes: 10, questions: [{ id: 'q1', text: 'A' }, { id: 'q2', text: 'B' }] } as unknown as Exam;
const part = (status: Part['status']): Part => ({
  id: status,
  at: 1,
  mode: 'text',
  status,
  raw: 'x',
  pieces: [],
  plain: 'x',
  latex: 'x',
  warnings: [],
  audioKey: 'k',
  seconds: 1,
  sttMs: 1,
  model: 'm',
});

describe('crash resume', () => {
  it('a new exam is not a comeback; one with any later step is', () => {
    const s = newSession(exam, { name: 'A', candidate: '1' });
    expect(isComeback(s)).toBe(false);
    s.log.push({ t: 2, action: 'open' });
    expect(isComeback(s)).toBe(true);
  });
  it('keeps done answers, marks a half-written part, keeps the pending take', () => {
    const s = newSession(exam, { name: 'A', candidate: '1' });
    s.current = 1;
    s.answers.q1 = [part('done'), part('writing')];
    s.pending = { q: 'q2', audioKey: 'e/q2/5', at: 5, seconds: 3 };
    const r = reviveSession(JSON.parse(JSON.stringify(s)));
    expect(r.answers.q1.map((p) => p.status)).toEqual(['done', 'error']);
    expect(r.pending).toEqual(s.pending);
    expect(r.current).toBe(1);
    expect(r.student).toEqual({ name: 'A', candidate: '1' });
  });
  it('drops a pending take for a question that is not in the paper', () => {
    const s = newSession(exam, { name: '', candidate: '' });
    s.pending = { q: 'gone', audioKey: 'k', at: 1, seconds: 1 };
    s.current = 9;
    const r = reviveSession(s);
    expect(r.pending).toBeUndefined();
    expect(r.current).toBe(0);
  });
});
