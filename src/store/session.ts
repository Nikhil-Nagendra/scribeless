// Exam session data. Saved on this device after each change.
import type { Mode, Piece } from '../lib/math';
import type { Exam } from '../exam/types';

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
  exam: Exam;
  student: { name: string; candidate: string };
  startedAt: number;
  finishedAt?: number;
  current: number;
  mode: Mode;
  answers: Record<string, Part[]>;
  removed: Record<string, Part[]>;
  log: LogEntry[];
}

const KEY = 'scribeless.session.v1';

export function newSession(exam: Exam, student: Session['student']): Session {
  const answers: Record<string, Part[]> = {};
  const removed: Record<string, Part[]> = {};
  for (const q of exam.questions) {
    answers[q.id] = [];
    removed[q.id] = [];
  }
  return {
    version: 1,
    exam,
    student,
    startedAt: Date.now(),
    current: 0,
    mode: 'text',
    answers,
    removed,
    log: [{ t: Date.now(), action: 'start' }],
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
    // A part that was in progress when the page closed has no text. Mark it.
    for (const parts of Object.values(s.answers)) {
      for (const p of parts) if (p.status === 'writing') p.status = 'error';
    }
    return s;
  } catch {
    return null;
  }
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
