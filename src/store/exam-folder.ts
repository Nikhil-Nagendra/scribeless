// One folder per exam on this computer: answer sheet, review page with audio, LaTeX, audit log, audio files.
// Chrome and Edge can write to a folder the admin picks once (File System Access API).
// Other browsers get the same files as one .zip download.
import { toAudit, toHtml, toLatex, toReviewHtml, download } from './export';
import { getAudio, type Session } from './session';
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

// ---- What goes in the folder ----

const safe = (s: string) => s.trim().replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'candidate';

/** Folder name: date, roll number, name. Pure; tested. */
export function examFolderName(s: Session): string {
  const d = new Date(s.startedAt);
  const p = (n: number) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
  return `${stamp}_Roll-${safe(s.student.candidate || '-')}_${safe(s.student.name || 'candidate')}`;
}

interface FileOut {
  path: string;
  data: Blob | string;
}

/** Every file of the exam folder. Audio is named by question and part: audio/q1-1.wav. */
export async function examFiles(s: Session): Promise<FileOut[]> {
  const audio: Record<string, string> = {};
  const files: FileOut[] = [];
  for (const [qi, q] of s.exam.questions.entries()) {
    const parts = (s.answers[q.id] ?? []).filter((p) => p.audioKey);
    let n = 0;
    for (const p of parts) {
      const blob = await getAudio(p.audioKey);
      if (!blob) continue;
      const path = `audio/q${qi + 1}-${++n}${p.status === 'done' ? '' : `-${p.status}`}.wav`;
      files.push({ path, data: blob });
      if (p.status === 'done') audio[p.id] = path;
    }
  }
  return [
    { path: 'answer-sheet.html', data: toHtml(s) },
    { path: 'review.html', data: toReviewHtml(s, audio) },
    { path: 'answer-sheet.tex', data: toLatex(s) },
    { path: 'audit.json', data: toAudit(s) },
    ...files,
  ];
}

/** Write the exam folder into the chosen folder. Returns the folder name. */
export async function writeExamFolder(root: DirHandle, s: Session): Promise<string> {
  const name = examFolderName(s);
  const dir = await root.getDirectoryHandle(name, { create: true });
  for (const f of await examFiles(s)) {
    const segs = f.path.split('/');
    let d = dir;
    for (const seg of segs.slice(0, -1)) d = await d.getDirectoryHandle(seg, { create: true });
    const w = await (await d.getFileHandle(segs.at(-1)!, { create: true })).createWritable();
    await w.write(f.data);
    await w.close();
  }
  return `${root.name}/${name}`;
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
