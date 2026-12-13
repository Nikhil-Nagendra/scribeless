import { describe, expect, it } from 'vitest';
import { audioFiles, cleanSubfolder, examFolderName } from './exam-folder';
import { newRunId } from './session';

describe('cleanSubfolder', () => {
  it('keeps a normal path', () => {
    expect(cleanSubfolder('2026/Class 10/Science')).toBe('2026/Class 10/Science');
  });
  it('accepts backslashes and extra slashes', () => {
    expect(cleanSubfolder('\\2026\\\\Science\\')).toBe('2026/Science');
  });
  it('removes "..", "." and characters that Windows forbids', () => {
    expect(cleanSubfolder('../a/./b:c*?/d. ')).toBe('a/bc/d');
  });
  it('gives an empty path for nothing', () => {
    expect(cleanSubfolder('  / ')).toBe('');
  });
});

describe('run ids and audio files', () => {
  const part = (id: string, at: number, status: 'done' | 'error' = 'done') =>
    ({ id, at, status, audioKey: `k-${id}`, mode: 'text', raw: '', pieces: [], plain: '', latex: '', warnings: [], seconds: 1, sttMs: 0, model: '' }) as never;
  const s = {
    version: 1,
    runId: 'run-20261213-093000-abcdef',
    startedAt: new Date(2026, 11, 13, 9, 30).getTime(),
    student: { name: 'Asha K', candidate: '42' },
    exam: { id: 'x', title: 'X', questions: [{ id: 'q1' }, { id: 'q2' }] },
    answers: { q1: [part('a', 1), part('c', 3, 'error')], q2: [part('d', 4)] },
    removed: { q1: [part('b', 2)], q2: [] },
    log: [],
    current: 0,
    mode: 'text',
  } as never;

  it('puts the run id in the folder name', () => {
    expect(examFolderName(s)).toBe('2026-12-13_0930_Roll-42_Asha-K_run-20261213-093000-abcdef');
  });
  it('names every recording, kept or removed, in the order spoken', () => {
    expect(audioFiles(s).map((a) => `${a.partId}:${a.path}`)).toEqual(['a:audio/q1-1.wav', 'b:audio/q1-2-removed.wav', 'c:audio/q1-3-error.wav', 'd:audio/q2-1.wav']);
  });
  it('makes run ids with date, time and a random tail', () => {
    expect(newRunId(new Date(2026, 11, 13, 9, 30, 5).getTime())).toMatch(/^run-20261213-093005-[a-z2-9]{6}$/);
    expect(newRunId(Date.now(), 'test')).toMatch(/^test-/);
    expect(newRunId()).not.toBe(newRunId());
  });
});
