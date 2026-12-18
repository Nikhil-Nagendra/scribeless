// Exam session data. Saved on this device after each change.
import type { Mode, Piece } from '../lib/math';
import type { Exam } from '../exam/types';
import { examTime, type ExamTime } from '../exam/time';

export interface Part {
  id: string;
  at: number;
  mode: Mode;
  status: 'writing' | 'done' | 'empty' | 'error';
  /** Exact words from speech-to-text. The app never changes them. */
  raw: string;
  pieces: Piece[];
  plain: string;
  latex: string;
  warnings: string[];
  audioKey: string;
  seconds: number;
  sttMs: number;
  model: string;
}

export interface LogEntry {
  t: number;
  action: string;
  q?: string;
  detail?: string;
}

export interface Session {
  version: 1;
  /** One id per run. The run's folder, audit log and audio all carry it. */
  runId?: string;
  exam: Exam;
  student: { name: string; candidate: string };
  startedAt: number;
  finishedAt?: number;
  /** Time rule, fixed when the exam starts: the paper's time and the compensatory time. Missing: no extra time. */
  time?: ExamTime;
  current: number;
  mode: Mode;
  answers: Record<string, Part[]>;
  removed: Record<string, Part[]>;
  /**
   * For each question, the removals that "redo" can put back, oldest first. Each removal is the ids of
   * its parts (in "removed"). An undo of 3 steps or a cleared answer is one removal.
   */
  redoStack?: Record<string, string[][]>;
  log: LogEntry[];
  /**
   * The take that is being written now. Its audio is saved before speech-to-text runs, so if the
   * page closes mid-way the app can write it again from the saved audio.
   */
  pending?: PendingTake;
}

export interface PendingTake {
  q: string;
  audioKey: string;
  at: number;
  seconds: number;
}

const KEY = 'scribeless.session.v1';

/** A short id for one run: date, time and 6 random letters. Pure apart from the clock and random. */
export function newRunId(now = Date.now(), prefix = 'run'): string {
  const d = new Date(now);
  const p = (n: number) => String(n).padStart(2, '0');
  const rand = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
  return `${prefix}-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${rand}`;
}

/** compensatory: the admin's switch for compensatory time (default on). */
export function newSession(exam: Exam, student: Session['student'], compensatory = true): Session {
  const answers: Record<string, Part[]> = {};
  const removed: Record<string, Part[]> = {};
  for (const q of exam.questions) {
    answers[q.id] = [];
    removed[q.id] = [];
  }
  const now = Date.now();
  return {
    version: 1,
    runId: newRunId(now),
    exam,
    student,
    startedAt: now,
    time: examTime(exam, compensatory),
    current: 0,
    mode: 'text',
    answers,
    removed,
    log: [{ t: now, action: 'start' }],
  };
}

export function saveSession(s: Session | null) {
  try {
    if (s) localStorage.setItem(KEY, JSON.stringify(s));
    else localStorage.removeItem(KEY);
  } catch {
    /* storage is full or blocked; the session stays in memory */
  }
}

export function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Session;
    if (s.version !== 1 || !s.exam?.questions) return null;
    return reviveSession(s);
  } catch {
    return null;
  }
}

/**
 * Make a session read from storage safe to continue. A part that was in progress has no text,
 * so mark it. Keep `pending`: its audio can be written again. Pure; tested.
 */
export function reviveSession(s: Session): Session {
  // A session from before run ids: give it one, from its start time.
  s.runId ??= newRunId(s.startedAt);
  for (const parts of Object.values(s.answers)) {
    for (const p of parts) if (p.status === 'writing') p.status = 'error';
  }
  if (s.pending && !s.exam.questions.some((q) => q.id === s.pending?.q)) delete s.pending;
  if (s.current < 0 || s.current >= s.exam.questions.length) s.current = 0;
  return s;
}

/** True when this exam screen continues an exam that was already open (a reload or a crash). */
export function isComeback(s: Session): boolean {
  return s.log.some((l) => l.action !== 'start');
}

export function answerPlain(parts: Part[]): string {
  return parts
    .filter((p) => p.status === 'done')
    .map((p) => p.plain)
    .join(' ');
}

// ---- Audio storage (IndexedDB) ----

const DB = 'scribeless-audio';
let dbp: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore('audio');
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  }
  return dbp;
}

export async function putAudio(key: string, blob: Blob) {
  try {
    const d = await db();
    await new Promise<void>((resolve, reject) => {
      const tx = d.transaction('audio', 'readwrite');
      tx.objectStore('audio').put(blob, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    /* audio is optional evidence; the text is still saved */
  }
}

export async function getAudio(key: string): Promise<Blob | null> {
  try {
    const d = await db();
    return await new Promise((resolve, reject) => {
      const r = d.transaction('audio').objectStore('audio').get(key);
      r.onsuccess = () => resolve((r.result as Blob) ?? null);
      r.onerror = () => reject(r.error);
    });
  } catch {
    return null;
  }
}

export async function clearAudio() {
  try {
    const d = await db();
    await new Promise<void>((resolve) => {
      const tx = d.transaction('audio', 'readwrite');
      tx.objectStore('audio').clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    /* nothing to clear */
  }
}
