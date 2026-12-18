import { describe, expect, it } from 'vitest';
import { redoSteps, removeSteps } from './steps';
import type { Part, Session } from './session';

const part = (id: string, status: Part['status'] = 'done'): Part => ({
  id, at: 0, mode: 'math', status, raw: id, pieces: [{ kind: 'text', text: id }], plain: id, latex: id, warnings: [], audioKey: '', seconds: 1, sttMs: 1, model: 't',
});
const session = (ids: string[]): Session =>
  ({ version: 1, exam: { id: 'e', title: 'E', durationMinutes: 10, questions: [{ id: 'q1', text: 'Q' }] }, student: { name: '', candidate: '' }, startedAt: 0, current: 0, mode: 'math', answers: { q1: ids.map((i) => part(i)) }, removed: { q1: [] }, log: [] }) as Session;
const ids = (s: Session) => s.answers.q1.map((p) => p.id);

describe('removing steps', () => {
  it('removes the last step, the last 2 or the last 3', () => {
    expect(ids(removeSteps(session(['a', 'b', 'c', 'd']), 'q1', 1).session)).toEqual(['a', 'b', 'c']);
    expect(ids(removeSteps(session(['a', 'b', 'c', 'd']), 'q1', 2).session)).toEqual(['a', 'b']);
    expect(ids(removeSteps(session(['a', 'b', 'c', 'd']), 'q1', 3).session)).toEqual(['a']);
  });
  it('removes what is there when fewer steps exist than asked', () => {
    const r = removeSteps(session(['a']), 'q1', 3);
    expect(r.gone.map((p) => p.id)).toEqual(['a']);
    expect(ids(r.session)).toEqual([]);
  });
  it('removes the complete answer as one removal, and skips parts that are not done', () => {
    const s = session(['a', 'b']);
    s.answers.q1.push(part('bad', 'error'));
    const r = removeSteps(s, 'q1', Infinity);
    expect(r.gone.map((p) => p.id)).toEqual(['a', 'b']);
    expect(ids(r.session)).toEqual(['bad']);
    expect(r.session.redoStack?.q1).toEqual([['a', 'b']]);
  });
  it('writes remove-part in the log and keeps the parts in "removed"', () => {
    const r = removeSteps(session(['a', 'b']), 'q1', 2, 5);
    expect(r.session.log).toEqual([{ t: 5, action: 'remove-part', q: 'q1', detail: 'a' }, { t: 5, action: 'remove-part', q: 'q1', detail: 'b' }]);
    expect(r.session.removed.q1.map((p) => p.id)).toEqual(['a', 'b']);
  });
  it('changes nothing when there is nothing to remove', () => {
    const s = session([]);
    expect(removeSteps(s, 'q1', 1)).toEqual({ session: s, gone: [] });
  });
});

describe('redo', () => {
  it('puts back a single removed step', () => {
    const r = redoSteps(removeSteps(session(['a', 'b']), 'q1', 1).session, 'q1', 7);
    expect(r.back.map((p) => p.id)).toEqual(['b']);
    expect(ids(r.session)).toEqual(['a', 'b']);
    expect(r.session.removed.q1).toEqual([]);
    expect(r.session.log.at(-1)).toEqual({ t: 7, action: 'restore-part', q: 'q1', detail: 'b' });
  });
  it('puts back 2 or 3 removed steps as one action, in their order', () => {
    for (const n of [2, 3]) {
      const r = redoSteps(removeSteps(session(['a', 'b', 'c', 'd']), 'q1', n).session, 'q1');
      expect(r.back).toHaveLength(n);
      expect(ids(r.session)).toEqual(['a', 'b', 'c', 'd']);
    }
  });
  it('puts back a confirmed complete-answer removal whole', () => {
    const r = redoSteps(removeSteps(session(['a', 'b', 'c', 'd', 'e']), 'q1', Infinity).session, 'q1');
    expect(ids(r.session)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });
  it('walks back through earlier removals with several redos, then has nothing', () => {
    let s = session(['a', 'b', 'c', 'd', 'e']);
    s = removeSteps(s, 'q1', 1).session; // e
    s = removeSteps(s, 'q1', 2).session; // c d
    s = removeSteps(s, 'q1', Infinity).session; // a b
    expect(ids(s)).toEqual([]);
    const r1 = redoSteps(s, 'q1');
    expect(ids(r1.session)).toEqual(['a', 'b']);
    const r2 = redoSteps(r1.session, 'q1');
    expect(ids(r2.session)).toEqual(['a', 'b', 'c', 'd']);
    const r3 = redoSteps(r2.session, 'q1');
    expect(ids(r3.session)).toEqual(['a', 'b', 'c', 'd', 'e']);
    const r4 = redoSteps(r3.session, 'q1');
    expect(r4.back).toEqual([]);
    expect(r4.session).toBe(r3.session);
  });
  it('has nothing to put back on a fresh answer or an old session with no stack', () => {
    expect(redoSteps(session(['a']), 'q1').back).toEqual([]);
    const old = session(['a']);
    old.removed.q1 = [part('x')]; // removed before the stack existed (or replaced by a new MCQ choice)
    expect(redoSteps(old, 'q1').back).toEqual([]);
  });
});
