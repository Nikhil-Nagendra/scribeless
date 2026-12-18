import { describe, expect, it } from 'vitest';
import { chosenLetter, scoreMcq } from './score';
import { SAMPLE_EXAMS } from './sample';
import { parseExam, type Exam } from './types';
import type { Part } from '../store/session';
import { toAudit } from '../store/export';
import type { Session } from '../store/session';

const part = (plain: string, raw = plain, status: Part['status'] = 'done'): Part => ({
  id: plain, at: 0, mode: 'text', status, raw, pieces: [{ kind: 'text', text: plain }], plain, latex: plain, warnings: [], audioKey: '', seconds: 1, sttMs: 1, model: 'test',
});

const GK = SAMPLE_EXAMS.find((e) => e.id === 'gk-mcq-10')!;

describe('the general knowledge MCQ exam', () => {
  it('has 10 four-option questions with a key, 20 minutes, 2 easy, 6-7 medium, 1-2 hard', () => {
    expect(GK.durationMinutes).toBe(20);
    expect(GK.questions).toHaveLength(10);
    for (const q of GK.questions) {
      expect(q.type).toBe('mcq');
      expect(q.options).toHaveLength(4);
      expect(q.answer).toMatch(/^[A-D]$/);
    }
    const count = (d: string) => GK.questions.filter((q) => q.difficulty === d).length;
    expect(count('easy')).toBe(2);
    expect(count('medium')).toBeGreaterThanOrEqual(6);
    expect(count('medium')).toBeLessThanOrEqual(7);
    expect(count('hard')).toBeGreaterThanOrEqual(1);
    expect(count('hard')).toBeLessThanOrEqual(2);
    expect(count('easy') + count('medium') + count('hard')).toBe(10);
  });
});

describe('chosen option', () => {
  const opts = ['Mercury', 'Venus', 'Mars', 'Jupiter'];
  it('reads a spoken or clicked choice, saved as "(C) Mars"', () => {
    expect(chosenLetter([part('(C) Mars', 'Option C')], opts)).toBe('C');
  });
  it('reads a typed answer: "Option C", "C", "c" or the option itself', () => {
    for (const t of ['Option C', 'C', 'c', 'Mars', 'option three']) expect(chosenLetter([part(t)], opts), t).toBe('C');
  });
  it('uses the last part, and only parts that are done', () => {
    expect(chosenLetter([part('(A) Mercury'), part('(C) Mars')], opts)).toBe('C');
    expect(chosenLetter([part('(A) Mercury'), part('(C) Mars', '', 'error')], opts)).toBe('A');
  });
  it('gives null when there is no clear choice', () => {
    expect(chosenLetter([], opts)).toBeNull();
    expect(chosenLetter([part('I do not know')], opts)).toBeNull();
  });
});

describe('scoreMcq', () => {
  it('scores right, wrong and not answered', () => {
    const answers = {
      q1: [part('(B) 366')], // right
      q2: [part('(A) Atlantic Ocean')], // wrong (D)
      q3: [part('Option B')], // typed, right
      q4: [part('carbon dioxide')], // typed option text, right
      q5: [part('c')], // right
      // q6..q10 not answered
    };
    const s = scoreMcq(GK, answers)!;
    expect(`${s.right} / ${s.total}`).toBe('4 / 10');
    expect(s.items[0]).toEqual({ id: 'q1', n: 1, chosen: 'B', correct: 'B', right: true });
    expect(s.items[1]).toMatchObject({ chosen: 'A', correct: 'D', right: false });
    expect(s.items[5]).toMatchObject({ chosen: null, right: false });
  });

  it('scores only multiple choice questions with a key; null when there are none', () => {
    const demo = SAMPLE_EXAMS.find((e) => e.id === 'quick-demo')!;
    expect(scoreMcq(demo, { q1: [part('(C) Mars')] })).toBeNull();
    const mixed: Exam = {
      ...demo,
      questions: demo.questions.map((q) => (q.id === 'q1' ? { ...q, answer: 'C' } : q)),
    };
    const s = scoreMcq(mixed, { q1: [part('(C) Mars')], q2: [part('x equals 4')], q3: [part('Diwali')] })!;
    expect(s).toEqual({ right: 1, total: 1, items: [{ id: 'q1', n: 1, chosen: 'C', correct: 'C', right: true }] });
  });

  it('puts the score in the audit file', () => {
    const session = { exam: GK, student: { name: 'A', candidate: '1' }, startedAt: 0, answers: { q1: [part('(B) 366')] }, removed: {}, log: [], mode: 'text', current: 0 } as unknown as Session;
    const audit = JSON.parse(toAudit(session));
    expect(audit.score.right).toBe(1);
    expect(audit.score.total).toBe(10);
    expect(audit.score.items).toHaveLength(10);
  });
});

describe('parseExam: answer key and difficulty', () => {
  const base = (q: Record<string, unknown>) => ({ title: 'T', questions: [{ id: 'q1', text: 'Pick', type: 'mcq', options: ['a', 'b', 'c'], ...q }] });
  it('accepts a letter in any case and a difficulty', () => {
    expect(parseExam(base({ answer: 'c', difficulty: 'hard' })).questions[0]).toMatchObject({ answer: 'C', difficulty: 'hard' });
  });
  it('rejects a bad key or difficulty', () => {
    expect(() => parseExam(base({ answer: 'D' }))).toThrow(/A to C/);
    expect(() => parseExam(base({ answer: 2 }))).toThrow(/option letter/);
    expect(() => parseExam(base({ answer: 'AB' }))).toThrow(/option letter/);
    expect(() => parseExam(base({ difficulty: 'tricky' }))).toThrow(/difficulty/);
    expect(() => parseExam({ title: 'T', questions: [{ id: 'q1', text: 'Write', answer: 'A' }] })).toThrow(/not multiple choice/);
  });
});
