// One folder per exam on this computer: answer sheet, review page with audio, LaTeX, audit log, audio files.
// Chrome and Edge can write to a folder the admin picks once (File System Access API).
// Other browsers get the same files as one .zip download. (Brave: turn on brave://flags/#file-system-access-api.)
import { toAudit, toHtml, toLatex, toReviewHtml, download } from './export';
import { getAudio, newRunId, type Session } from './session';
import { makeZip } from './zip';

type Perm = 'granted' | 'denied' | 'prompt';
interface DirHandle {
  name: string;
  getDirectoryHandle(name: string, o?: { create?: boolean }): Promise<DirHandle>;
  getFileHandle(name: string, o?: { create?: boolean }): Promise<{ createWritable(): Promise<{ write(d: Blob | string): Promise<void>; close(): Promise<void> }> }>;
  queryPermission?(o: { mode: 'readwrite' }): Promise<Perm>;
  requestPermission?(o: { mode: 'readwrite' }): Promise<Perm>;
}
type Picker = (o?: { id?: string; mode?: 'readwrite' }) => Promise<DirHandle>;

export const canPickFolder = () => typeof (window as unknown as { showDirectoryPicker?: Picker }).showDirectoryPicker === 'function';

// ---- The chosen folder is kept in IndexedDB (a folder handle cannot go in localStorage). ----
const DB = 'scribeless-folder';
const KEY = 'exams';

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('h');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

async function saveHandle(h: DirHandle | null) {
  const d = await db();
  await new Promise<void>((resolve, reject) => {
    const tx = d.transaction('h', 'readwrite');
    if (h) tx.objectStore('h').put(h, KEY);
    else tx.objectStore('h').delete(KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getExamFolder(): Promise<DirHandle | null> {
  try {
    const d = await db();
    return await new Promise((resolve) => {
      const r = d.transaction('h').objectStore('h').get(KEY);
      r.onsuccess = () => resolve((r.result as DirHandle) ?? null);
      r.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

/** Admin: choose the folder where every exam gets its own folder. Must run from a click. */
export async function pickExamFolder(): Promise<DirHandle | null> {
  const pick = (window as unknown as { showDirectoryPicker?: Picker }).showDirectoryPicker;
  if (!pick) return null;
  try {
    const h = await pick({ id: 'scribeless-exams', mode: 'readwrite' });
    await saveHandle(h);
    return h;
  } catch {
    return null; // cancelled
  }
}

export async function forgetExamFolder() {
  await saveHandle(null).catch(() => undefined);
}

/** True if the app may write now. ask: show the browser prompt (needs a click). */
export async function folderReady(h: DirHandle, ask: boolean): Promise<boolean> {
  try {
    const o = { mode: 'readwrite' as const };
    if ((await h.queryPermission?.(o)) === 'granted') return true;
    return ask ? (await h.requestPermission?.(o)) === 'granted' : false;
  } catch {
    return false;
  }
}

// ---- A folder path inside the chosen folder, for example "2026/Science". The admin sets it; the app creates it. ----
const SUB_KEY = 'scribeless.examSubfolder.v1';

/** Clean a folder path: "/" or "\\" between folders; no "..", no characters that Windows forbids. Pure; tested. */
export function cleanSubfolder(p: string): string {
  return p
    .split(/[\\/]+/)
    // eslint-disable-next-line no-control-regex -- control characters are not allowed in folder names
    .map((x) => x.replace(/[<>:"|?*\u0000-\u001f]/g, '').trim().replace(/[. ]+$/, ''))
    .filter((x) => x && x !== '.' && x !== '..')
    .join('/');
}

export const getSubfolder = (): string => cleanSubfolder(localStorage.getItem(SUB_KEY) ?? '');
export const setSubfolder = (p: string) => localStorage.setItem(SUB_KEY, cleanSubfolder(p));

/** Open a folder path inside root. Missing folders are created. */
async function openPath(root: DirHandle, path: string): Promise<DirHandle> {
  let d = root;
  for (const seg of cleanSubfolder(path).split('/').filter(Boolean)) d = await d.getDirectoryHandle(seg, { create: true });
  return d;
}

/** Admin: create the folder path inside the chosen folder and save exams there. Returns the full name. */
export async function createSubfolder(root: DirHandle, path: string): Promise<string> {
  const p = cleanSubfolder(path);
  await openPath(root, p);
  setSubfolder(p);
  return p ? `${root.name}/${p}` : root.name;
}

// ---- What goes in the folder ----

const safe = (s: string) => s.trim().replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'candidate';

/** Folder name: date, roll number, name. Pure; tested. */
export function examFolderName(s: Session): string {
  const d = new Date(s.startedAt);
  const p = (n: number) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
  const run = s.runId ? `_${s.runId}` : '';
  return `${stamp}_Roll-${safe(s.student.candidate || '-')}_${safe(s.student.name || 'candidate')}${run}`;
}

interface FileOut {
  path: string;
  data: Blob | string;
}

/**
 * Every file of the exam folder. Audio is named by question and part: audio/q1-1.wav.
 * Parts that were removed or failed keep their audio too: audio/q1-2-removed.wav.
 * audit.json links each part id to its audio file, so every recording can be traced.
 */
export async function examFiles(s: Session, withAudio = true): Promise<FileOut[]> {
  const audio: Record<string, string> = {};
  const done: Record<string, string> = {};
  const files: FileOut[] = [];
  for (const a of audioFiles(s)) {
    audio[a.partId] = a.path;
    if (a.done) done[a.partId] = a.path;
    if (withAudio) files.push({ path: a.path, data: (await getAudio(a.audioKey)) ?? new Blob() });
  }
  return [
    { path: 'answer-sheet.html', data: toHtml(s) },
    { path: 'review.html', data: toReviewHtml(s, done) },
    { path: 'answer-sheet.tex', data: toLatex(s) },
    { path: 'audit.json', data: toAudit(s, audio) },
    ...files.filter((f) => (f.data as Blob).size !== 0),
  ];
}

interface AudioFile {
  path: string;
  audioKey: string;
  partId: string;
  done: boolean;
}

/** The audio file of every part, kept or removed, in the order the student spoke. Pure; tested. */
export function audioFiles(s: Session): AudioFile[] {
  const out: AudioFile[] = [];
  for (const [qi, q] of s.exam.questions.entries()) {
    const parts = [...(s.answers[q.id] ?? []).map((p) => ({ p, tag: p.status === 'done' ? '' : `-${p.status}` })), ...(s.removed?.[q.id] ?? []).map((p) => ({ p, tag: '-removed' }))]
      .filter(({ p }) => p.audioKey)
      .sort((a, b) => a.p.at - b.p.at);
    let n = 0;
    for (const { p, tag } of parts) out.push({ path: `audio/q${qi + 1}-${++n}${tag}.wav`, audioKey: p.audioKey, partId: p.id, done: !tag });
  }
  return out;
}

async function writeFile(dir: DirHandle, path: string, data: Blob | string) {
  const segs = path.split('/');
  let d = dir;
  for (const seg of segs.slice(0, -1)) d = await d.getDirectoryHandle(seg, { create: true });
  const w = await (await d.getFileHandle(segs.at(-1)!, { create: true })).createWritable();
  await w.write(data);
  await w.close();
}

/** Write the exam folder into the chosen folder. Returns the folder name. */
export async function writeExamFolder(root: DirHandle, s: Session): Promise<string> {
  const name = examFolderName(s);
  const sub = getSubfolder();
  const dir = await (await openPath(root, sub)).getDirectoryHandle(name, { create: true });
  for (const f of await examFiles(s)) await writeFile(dir, f.path, f.data);
  return [root.name, sub, name].filter(Boolean).join('/');
}

// ---- Live saving while the exam runs ----
// After each change, the audit log and answer sheet are written again, and each new recording once.
// It never shows a browser prompt: the admin allows the folder on the admin page ("Allow on every visit").

const written = new Set<string>();
let timer: ReturnType<typeof setTimeout> | undefined;
let latest: Session | null = null;
let running: Promise<void> = Promise.resolve();

async function syncNow(s: Session) {
  const root = await getExamFolder();
  if (!root || !(await folderReady(root, false))) return;
  const dir = await (await openPath(root, getSubfolder())).getDirectoryHandle(examFolderName(s), { create: true });
  for (const f of await examFiles(s, false)) await writeFile(dir, f.path, f.data);
  for (const a of audioFiles(s)) {
    // A part's file name changes when it is removed: key on name and recording together.
    const id = `${examFolderName(s)}/${a.path}/${a.audioKey}`;
    if (written.has(id)) continue;
    const blob = await getAudio(a.audioKey);
    if (!blob) continue;
    await writeFile(dir, a.path, blob);
    written.add(id);
  }
}

/** Save the run's folder soon (debounced). Errors are ignored: the end of the exam saves again. */
export function syncExamFolder(s: Session, delayMs = 1500) {
  latest = s;
  clearTimeout(timer);
  timer = setTimeout(() => {
    const now = latest;
    if (!now) return;
    running = running.then(() => syncNow(now)).catch(() => undefined);
  }, delayMs);
}

// ---- Admin tests (microphone, speaker) ----

export type TestKind = 'microphone' | 'speaker';

/**
 * Save one admin test in tests/<run id>_<kind>/: log.json and, for the microphone, recording.wav.
 * Returns the folder path, or null when no folder is chosen or allowed.
 */
export async function saveTestRun(kind: TestKind, details: Record<string, unknown>, wav?: Blob): Promise<string | null> {
  try {
    const root = await getExamFolder();
    if (!root || !(await folderReady(root, false))) return null;
    const runId = newRunId(Date.now(), 'test');
    const name = `${runId}_${kind}`;
    const dir = await (await (await openPath(root, getSubfolder())).getDirectoryHandle('tests', { create: true })).getDirectoryHandle(name, { create: true });
    const log = { app: 'Scribeless', runId, kind, at: new Date().toISOString(), userAgent: navigator.userAgent, ...details, audio: wav ? 'recording.wav' : null };
    await writeFile(dir, 'log.json', JSON.stringify(log, null, 2));
    if (wav) await writeFile(dir, 'recording.wav', wav);
    return [root.name, getSubfolder(), 'tests', name].filter(Boolean).join('/');
  } catch {
    return null;
  }
}

/** The same folder as one .zip download. */
export async function downloadExamZip(s: Session) {
  const name = examFolderName(s);
  const enc = new TextEncoder();
  const entries = await Promise.all(
    (await examFiles(s)).map(async (f) => ({
      path: `${name}/${f.path}`,
      data: typeof f.data === 'string' ? enc.encode(f.data) : new Uint8Array(await f.data.arrayBuffer()),
    })),
  );
  download(`${name}.zip`, new Blob([makeZip(entries)], { type: 'application/zip' }));
}
