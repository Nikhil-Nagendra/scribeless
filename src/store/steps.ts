// Removing and putting back the steps (parts) of an answer. Pure; tested.
// Every removal is one group on the question's redo stack. "Redo" puts back the newest group whole,
// in its order. Redo again puts back the group before it.
import type { Part, Session } from './session';

/** Remove the last n written steps of question qid. n = Infinity removes the full answer. */
export function removeSteps(s: Session, qid: string, n: number, now = Date.now()): { session: Session; gone: Part[] } {
  const list = s.answers[qid] ?? [];
  const idxs: number[] = [];
  for (let i = list.length - 1; i >= 0 && idxs.length < n; i--) if (list[i].status === 'done') idxs.push(i);
  if (!idxs.length) return { session: s, gone: [] };
  const gone = idxs.map((i) => list[i]).reverse();
  const stack = s.redoStack?.[qid] ?? [];
  return {
    gone,
    session: {
      ...s,
      answers: { ...s.answers, [qid]: list.filter((_, i) => !idxs.includes(i)) },
      removed: { ...s.removed, [qid]: [...(s.removed[qid] ?? []), ...gone] },
      redoStack: { ...s.redoStack, [qid]: [...stack, gone.map((p) => p.id)] },
      log: [...s.log, ...gone.map((p) => ({ t: now, action: 'remove-part', q: qid, detail: p.raw }))],
    },
  };
}

/** Put back the newest removal of question qid: all its steps, in their order, at the end of the answer. */
export function redoSteps(s: Session, qid: string, now = Date.now()): { session: Session; back: Part[] } {
  const stack = s.redoStack?.[qid] ?? [];
  const removed = s.removed[qid] ?? [];
  // Skip a group whose steps are no longer in "removed" (a session from before the stack).
  for (let g = stack.length - 1; g >= 0; g--) {
    const ids = stack[g];
    const back = ids.map((id) => removed.find((p) => p.id === id)).filter((p): p is Part => !!p);
    if (!back.length) continue;
    return {
      back,
      session: {
        ...s,
        answers: { ...s.answers, [qid]: [...(s.answers[qid] ?? []), ...back] },
        removed: { ...s.removed, [qid]: removed.filter((p) => !ids.includes(p.id)) },
        redoStack: { ...s.redoStack, [qid]: stack.slice(0, g) },
        log: [...s.log, ...back.map((p) => ({ t: now, action: 'restore-part', q: qid, detail: p.raw }))],
      },
    };
  }
  return { session: s, back: [] };
}
