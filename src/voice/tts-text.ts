// Pure text helpers for the voice workers. No browser code, so tests can import it.

/**
 * Split text into short parts. Short parts start to play sooner.
 * Parts end at . ! ? ; : । or a new line. A part longer than 220 characters splits at commas and spaces.
 */
export function splitText(text: string): string[] {
  const parts = text.match(/[^.!?;:।\n]+[.!?;:।]*|\n+/g) ?? [text];
  const out: string[] = [];
  for (const p of parts) {
    const t = p.trim();
    if (!t) continue;
    if (t.length > 220) {
      let buf = '';
      for (const w of t.split(/(?<=,)\s+|\s+/)) {
        if ((buf + ' ' + w).length > 200) {
          out.push(buf.trim());
          buf = w;
        } else buf += ' ' + w;
      }
      if (buf.trim()) out.push(buf.trim());
    } else out.push(t);
  }
  return out;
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
