// Turn one recording into text. Shared by the exam, the form and the guide.
import type { Recording } from './recorder';
import { getStt } from './instance';

/** Return the exact words, or null when the take has no speech. */
export async function takeToText(rec: Recording): Promise<{ text: string; ms: number } | null> {
  // Whisper can invent words ("you", "Thank you.") from silence. Do not send silence to it.
  if (rec.speechSeconds < 0.25 || rec.pcm16k.length < 16000 * 0.3) return null;
  const { text, ms } = await getStt().transcribe(rec.pcm16k);
  // Remove Whisper's non-speech tags, for example [BLANK_AUDIO] or (music).
  const clean = text.replace(/\[[^\]]*\]|\([^)]*(music|silence|blank|noise)[^)]*\)/gi, '').trim();
  if (!clean || !/[\p{L}\p{N}]/u.test(clean)) return null;
  return { text: clean, ms };
}
