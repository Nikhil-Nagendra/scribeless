import { describe, expect, it } from 'vitest';
import { parseExam, questionKind, EXAM_LANGS, type Exam } from './types';
import { SAMPLE_EXAM, SAMPLE_EXAMS } from './sample';

const SCRIPT: Record<string, RegExp> = {
  hi: /[ऀ-ॿ]/,
  kn: /[ಀ-೿]/,
  ta: /[஀-௿]/,
  te: /[ఀ-౿]/,
};

const hasMaths = (s: string) => s.includes('$');

describe('sample exams', () => {
  it('has the expected set of papers', () => {
    expect(SAMPLE_EXAMS.length).toBeGreaterThanOrEqual(10);
    expect(SAMPLE_EXAM).toBe(SAMPLE_EXAMS[0]);
    const ids = SAMPLE_EXAMS.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const lang of EXAM_LANGS) expect(SAMPLE_EXAMS.some((e) => e.lang === lang)).toBe(true);
    const demo = SAMPLE_EXAMS.find((e) => e.id === 'quick-demo');
    expect(demo?.questions).toHaveLength(3);
    expect(demo?.durationMinutes).toBe(10);
  });

  describe.each(SAMPLE_EXAMS.map((e) => [e.id, e] as [string, Exam]))('%s', (_id, exam) => {
    it('parses with parseExam and keeps every field', () => {
      expect(parseExam(exam)).toEqual(JSON.parse(JSON.stringify(exam)));
      // Round trip through JSON, as a teacher file would be.
      expect(parseExam(JSON.parse(JSON.stringify(exam)))).toEqual(parseExam(exam));
    });

    it('has a valid id, sections and question ids', () => {
      expect(exam.id).toMatch(/^[\w.-]{1,64}$/);
      for (const q of exam.questions) expect(q.id).toMatch(/^[\w.-]{1,64}$/);
      if (exam.id !== 'quick-demo') {
        expect(exam.questions.length).toBeGreaterThanOrEqual(4);
        expect(exam.questions.length).toBeLessThanOrEqual(10);
        for (const q of exam.questions) expect(q.section).toBeTruthy();
      }
      for (const q of exam.questions) expect(q.marks).toBeGreaterThan(0);
    });

    it('has options only on multiple choice questions', () => {
      for (const q of exam.questions) {
        if (questionKind(q) === 'mcq') {
          expect(q.options!.length).toBeGreaterThanOrEqual(2);
          expect(q.options!.length).toBeLessThanOrEqual(6);
          if (q.options!.some(hasMaths)) expect(q.spokenOptions).toHaveLength(q.options!.length);
        } else {
          expect(q.options).toBeUndefined();
          expect(q.spokenOptions).toBeUndefined();
        }
      }
    });

    it('has spoken words for every question with maths', () => {
      for (const q of exam.questions) {
        if (hasMaths(q.text)) {
          expect(q.spoken, q.id).toBeTruthy();
          expect(hasMaths(q.spoken!), q.id).toBe(false);
        }
      }
      for (const q of exam.questions) for (const s of q.spokenOptions ?? []) expect(hasMaths(s)).toBe(false);
    });

    it('states the correct total marks when it says one', () => {
      const m = exam.instructions?.match(/total is (\d+) marks/);
      if (m) expect(exam.questions.reduce((t, q) => t + (q.marks ?? 0), 0)).toBe(Number(m[1]));
    });

    const re = SCRIPT[exam.lang ?? 'en'];
    if (re) {
      it(`is written in the ${exam.lang} script`, () => {
        const texts = [exam.title, exam.instructions ?? '', exam.subject ?? '', exam.level ?? ''];
        for (const q of exam.questions) texts.push(q.text, q.section ?? '', ...(q.options ?? []));
        for (const t of texts.filter(Boolean)) {
          expect(t, t).toMatch(re);
          expect(t, t).not.toMatch(/[A-Za-z]/);
        }
      });
    }
  });
});

describe('questionKind', () => {
  it('defaults to written', () => {
    expect(questionKind({})).toBe('written');
    expect(questionKind({ type: 'mcq' })).toBe('mcq');
    expect(questionKind({ type: 'truefalse' })).toBe('truefalse');
  });
});

describe('parseExam: new fields', () => {
  const base = (q: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
    title: 'T',
    questions: [{ id: 'q1', text: 'Pick one', ...q }],
    ...extra,
  });

  it('accepts a valid mcq, truefalse and exam metadata', () => {
    const e = parseExam(
      base(
        { type: 'mcq', options: [' a ', 'b'], spokenOptions: ['ay', 'bee'], section: ' Section A ' },
        { lang: 'hi', subject: 'Maths', level: 'Class 10' },
      ),
    );
    expect(e.questions[0]).toMatchObject({ type: 'mcq', options: ['a', 'b'], spokenOptions: ['ay', 'bee'], section: 'Section A' });
    expect(e).toMatchObject({ lang: 'hi', subject: 'Maths', level: 'Class 10' });
    expect(parseExam(base({ type: 'truefalse' })).questions[0].type).toBe('truefalse');
  });

  it('leaves old exam files unchanged', () => {
    const e = parseExam(base({}));
    expect(e.lang).toBeUndefined();
    expect(e.questions[0].type).toBeUndefined();
    expect(questionKind(e.questions[0])).toBe('written');
  });

  it('rejects bad multiple choice questions', () => {
    expect(() => parseExam(base({ type: 'mcq' }))).toThrow(/needs "options"/);
    expect(() => parseExam(base({ type: 'mcq', options: 'a,b' }))).toThrow(/must be a list/);
    expect(() => parseExam(base({ type: 'mcq', options: ['a'] }))).toThrow(/2 to 6 options/);
    expect(() => parseExam(base({ type: 'mcq', options: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] }))).toThrow(/2 to 6 options/);
    expect(() => parseExam(base({ type: 'mcq', options: ['a', ''] }))).toThrow(/options\[1\]/);
    expect(() => parseExam(base({ type: 'mcq', options: ['a', 3] }))).toThrow(/options\[1\]/);
    expect(() => parseExam(base({ type: 'mcq', options: ['a', 'b'.repeat(501)] }))).toThrow(/too long/);
    expect(() => parseExam(base({ type: 'mcq', options: ['a', 'b'], spokenOptions: ['a'] }))).toThrow(/same number/);
    expect(() => parseExam(base({ type: 'quiz' }))).toThrow(/type/);
  });

  it('rejects options on other question types', () => {
    expect(() => parseExam(base({ options: ['a', 'b'] }))).toThrow(/not multiple choice/);
    expect(() => parseExam(base({ type: 'truefalse', options: ['True', 'False'] }))).toThrow(/not multiple choice/);
    expect(() => parseExam(base({ spokenOptions: ['a', 'b'] }))).toThrow(/no "options"/);
  });

  it('rejects bad lang, section, subject and level', () => {
    expect(() => parseExam(base({}, { lang: 'fr' }))).toThrow(/"lang" must be one of/);
    expect(() => parseExam(base({}, { lang: 5 }))).toThrow(/lang/);
    expect(() => parseExam(base({ section: 'x'.repeat(121) }))).toThrow(/too long/);
    expect(() => parseExam(base({ section: 7 }))).toThrow(/section/);
    expect(() => parseExam(base({}, { subject: '' }))).toThrow(/subject/);
    expect(() => parseExam(base({}, { level: 'x'.repeat(121) }))).toThrow(/level/);
  });
});
