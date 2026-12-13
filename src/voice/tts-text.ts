// Pure text helpers for the voice workers. No browser code, so tests can import it.

/** Silence after a part, in seconds at normal speed. A new line starts a new point and gets the longest pause. */
export const PAUSE = { point: 0.7, sentence: 0.4, clause: 0.25, letter: 0.2, comma: 0.12, word: 0.04 } as const;

export interface TimedPart {
  text: string;
  /** Seconds of silence to leave after this part. */
  pause: number;
}

/** How long to pause after a part, from how it ends. */
export function pauseAfter(part: string): number {
  const t = part.replace(/["'”’)\]]+$/, '');
  // An option letter ("A.") is not the end of a thought. Keep the pause short.
  if (/[.!?।]$/.test(t)) return t.replace(/[^\p{L}\p{N}]/gu, '').length <= 2 ? PAUSE.letter : PAUSE.sentence;
  if (/[;:]$/.test(t)) return PAUSE.clause;
  if (/,$/.test(t)) return PAUSE.comma;
  return PAUSE.word;
}

/**
 * Split text into short parts, each with the pause to leave after it. Short parts start to play sooner.
 * Parts end at . ! ? ; : । or a new line. A part longer than 220 characters splits at commas and spaces.
 */
export function splitTimed(text: string): TimedPart[] {
  const parts = text.match(/[^.!?;:।\n]+[.!?;:।]*|\n+/g) ?? [text];
  const out: TimedPart[] = [];
  for (const p of parts) {
    if (p.startsWith('\n')) {
      const last = out[out.length - 1];
      if (last) last.pause = Math.max(last.pause, PAUSE.point);
      continue;
    }
    const t = p.trim();
    if (!t) continue;
    if (t.length > 220) {
      const pieces: string[] = [];
      let buf = '';
      for (const w of t.split(/(?<=,)\s+|\s+/)) {
        if ((buf + ' ' + w).length > 200) {
          pieces.push(buf.trim());
          buf = w;
        } else buf += ' ' + w;
      }
      if (buf.trim()) pieces.push(buf.trim());
      for (const piece of pieces) out.push({ text: piece, pause: pauseAfter(piece) });
    } else out.push({ text: t, pause: pauseAfter(t) });
  }
  return out;
}

/**
 * Split a long first part at a comma, so the first sound plays sooner. The voice builds one part
 * at a time and plays nothing until the first part is ready. Later parts are built while earlier
 * ones play, so only the first part matters. Pure; tested.
 */
export function quickStart(parts: TimedPart[], max = 80): TimedPart[] {
  const first = parts[0];
  if (!first || first.text.length <= max) return parts;
  const head = first.text.slice(0, max);
  const at = head.lastIndexOf(', ');
  if (at < 20) return parts;
  const a = first.text.slice(0, at + 1);
  const b = first.text.slice(at + 2).trim();
  if (!b) return parts;
  return [{ text: a, pause: PAUSE.comma }, { text: b, pause: first.pause }, ...parts.slice(1)];
}

/** Parts for a voice: splitTimed, with a short first part. */
export function splitSpeech(text: string): TimedPart[] {
  return quickStart(splitTimed(text));
}

/**
 * Sound made recently, keyed by voice, speed and text. A repeated prompt or question then plays
 * at once. Keeps the newest entries up to a size limit. Get and set copy the samples, because
 * the caller sends its buffer to another thread. Pure; tested.
 */
export class AudioCache {
  private map = new Map<string, { pcm: Float32Array; rate: number }>();
  private bytes = 0;
  private maxBytes: number;
  constructor(maxBytes = 16 * 1024 * 1024) {
    this.maxBytes = maxBytes;
  }
  get(key: string): { pcm: Float32Array; rate: number } | undefined {
    const hit = this.map.get(key);
    if (!hit) return undefined;
    // Newest last.
    this.map.delete(key);
    this.map.set(key, hit);
    return { pcm: hit.pcm.slice(), rate: hit.rate };
  }
  set(key: string, pcm: Float32Array, rate: number) {
    if (pcm.byteLength > this.maxBytes / 4) return;
    const old = this.map.get(key);
    if (old) {
      this.bytes -= old.pcm.byteLength;
      this.map.delete(key);
    }
    this.map.set(key, { pcm: pcm.slice(), rate });
    this.bytes += pcm.byteLength;
    for (const [k, v] of this.map) {
      if (this.bytes <= this.maxBytes) break;
      this.map.delete(k);
      this.bytes -= v.pcm.byteLength;
    }
  }
  get size() {
    return this.map.size;
  }
}

/** The parts of splitTimed, without the pauses. */
export function splitText(text: string): string[] {
  return splitTimed(text).map((p) => p.text);
}

/**
 * Turn the phonemes of one sentence into Piper model input ids, with the model's own table.
 * Layout: start mark, pad, then each phoneme followed by a pad, then the end mark.
 * A phoneme that the table does not have is skipped.
 */
export function phonemesToIds(phonemes: string[], map: Record<string, number[]>): number[] {
  const pad = map['_']?.[0] ?? 0;
  const ids = [map['^']?.[0] ?? 1, pad];
  for (const p of phonemes) {
    const m = map[p];
    if (!m) continue;
    for (const id of m) ids.push(id, pad);
  }
  ids.push(map['$']?.[0] ?? 2);
  return ids;
}

/** True when a sound buffer has samples, all finite, and is not silent. */
export function audioLooksValid(pcm: Float32Array): boolean {
  if (pcm.length === 0) return false;
  let peak = 0;
  for (const s of pcm) {
    if (!Number.isFinite(s)) return false;
    peak = Math.max(peak, Math.abs(s));
  }
  return peak > 1e-4;
}
