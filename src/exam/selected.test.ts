import { describe, expect, it } from 'vitest';
import { DEFAULT_EXAM, examFromSaved, examToSaved } from './selected';
import { SAMPLE_EXAMS } from './sample';

describe('Saved paper choice', () => {
  it('saves a demo paper by id and reads it back', () => {
    const e = SAMPLE_EXAMS[1];
    expect(JSON.parse(examToSaved(e))).toEqual({ id: e.id });
    expect(examFromSaved(examToSaved(e))).toBe(e);
  });
  it('saves a teacher file whole', () => {
    const own = { ...SAMPLE_EXAMS[0], id: 'teacher-1', title: 'Teacher paper' };
    const back = examFromSaved(examToSaved(own));
    expect(back.title).toBe('Teacher paper');
    expect(back.questions.length).toBe(own.questions.length);
  });
  it('gives the quick demo for nothing, junk or an unknown id', () => {
    expect(examFromSaved(null)).toBe(DEFAULT_EXAM);
    expect(examFromSaved('{oops')).toBe(DEFAULT_EXAM);
    expect(examFromSaved('{"id":"gone"}')).toBe(DEFAULT_EXAM);
    expect(examFromSaved('{"exam":{"title":1}}')).toBe(DEFAULT_EXAM);
    expect(DEFAULT_EXAM.id).toBe('quick-demo');
  });
});
