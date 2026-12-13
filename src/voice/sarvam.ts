// Optional cloud speech from Sarvam AI (an Indian company). Off by default.
// The invigilator turns it on by pasting their own API key. The key stays on this device.
// When it is on, the student's audio goes to Sarvam's servers. The app says this clearly.
import type { Lang } from '../lib/i18n';
import { encodeWav } from './recorder';

const BASE = 'https://api.sarvam.ai';
const CODE: Record<Lang, string> = { en: 'en-IN', hi: 'hi-IN', kn: 'kn-IN', ta: 'ta-IN', te: 'te-IN' };

/** Bulbul v3 speakers, from Sarvam's API reference. 'priya' was the only speaker before the picker. */
export const SARVAM_SPEAKERS = [
  'shubh', 'aditya', 'ritu', 'priya', 'neha', 'rahul', 'pooja', 'rohan', 'simran', 'kavya', 'amit', 'dev', 'ishita',
  'shreya', 'ratan', 'varun', 'manan', 'sumit', 'roopa', 'kabir', 'aayan', 'ashutosh', 'advait', 'anand', 'tanya',
  'tarun', 'sunny', 'mani', 'gokul', 'vijay', 'shruti', 'suhani', 'mohit', 'kavitha', 'rehan', 'soham', 'rupali',
] as const;
export type SarvamSpeaker = (typeof SARVAM_SPEAKERS)[number];
export const DEFAULT_SARVAM_SPEAKER: SarvamSpeaker = 'priya';

/** Read a saved speaker. A name that Bulbul v3 does not know gives the default. */
export function normalizeSarvamSpeaker(v: unknown): SarvamSpeaker {
  return SARVAM_SPEAKERS.includes(v as SarvamSpeaker) ? (v as SarvamSpeaker) : DEFAULT_SARVAM_SPEAKER;
}

async function check(r: Response): Promise<Response> {
  if (r.ok) return r;
  if (r.status === 401 || r.status === 403) throw new Error('Sarvam rejected the API key');
  if (r.status === 402) throw new Error('Sarvam credits are used up');
  if (r.status === 429) throw new Error('Sarvam rate limit; try again');
  throw new Error(`Sarvam error ${r.status}`);
}

/**
 * Join sentences into pieces of at most max characters, for Bulbul (limit 2,500). Small pieces start
 * the voice sooner. A sentence longer than max is cut at a space. No text is lost. Pure; tested.
 */
export function packChunks(sentences: string[], max = 500): string[] {
  const out: string[] = [];
  let cur = '';
  const push = (x: string) => {
    if (x.trim()) out.push(x.trim());
  };
  for (const raw of sentences) {
    let s = raw.trim();
    while (s.length > max) {
      const cut = s.lastIndexOf(' ', max) > 0 ? s.lastIndexOf(' ', max) : max;
      push(cur);
      cur = '';
      push(s.slice(0, cut));
      s = s.slice(cut).trim();
    }
    if (cur && cur.length + 1 + s.length > max) {
      push(cur);
      cur = s;
    } else cur = cur ? `${cur} ${s}` : s;
  }
  push(cur);
  return out;
}

export type KeyCheck = 'ok' | 'bad' | 'credits' | 'offline';

/**
 * Check a key with the cheapest call (language detection of one word).
 * 'credits': the key is real but has no credits left. 'offline': no answer, so the key is not known.
 */
export async function checkSarvamKey(key: string, signal?: AbortSignal): Promise<KeyCheck> {
  try {
    const r = await fetch(`${BASE}/text-lid`, {
      method: 'POST',
      headers: { 'api-subscription-key': key, 'content-type': 'application/json' },
      body: JSON.stringify({ input: 'hello' }),
      signal,
    });
    if (r.ok) return 'ok';
    if (r.status === 402) return 'credits';
    if (r.status === 401 || r.status === 403) return 'bad';
    return r.status === 429 ? 'ok' : 'offline';
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    return 'offline';
  }
}

/** Speech-to-text with saaras:v4. keyterms help with names and subject words. */
export async function sarvamTranscribe(pcm16k: Float32Array, lang: Lang, key: string, keyterms: string[] = []): Promise<string> {
  const form = new FormData();
  form.append('file', encodeWav(pcm16k, 16000), 'take.wav');
  form.append('model', 'saaras:v4');
  form.append('language_code', CODE[lang]);
  form.append('mode', 'transcribe');
  const terms = keyterms.map((k) => k.trim()).filter(Boolean).slice(0, 50);
  if (terms.length) form.append('keyterms', JSON.stringify(terms));
  const r = await check(await fetch(`${BASE}/speech-to-text`, { method: 'POST', headers: { 'api-subscription-key': key }, body: form }));
  const j = (await r.json()) as { transcript?: string };
  return (j.transcript ?? '').trim();
}

/** Text-to-speech with bulbul:v3. Returns WAV bytes. */
export async function sarvamSpeak(text: string, lang: Lang, key: string, pace = 1, speaker: SarvamSpeaker = DEFAULT_SARVAM_SPEAKER): Promise<ArrayBuffer> {
  const r = await check(
    await fetch(`${BASE}/text-to-speech`, {
      method: 'POST',
      headers: { 'api-subscription-key': key, 'content-type': 'application/json' },
      body: JSON.stringify({ text: text.slice(0, 2500), language_code: CODE[lang], model: 'bulbul:v3', speaker, pace: Math.min(2, Math.max(0.5, pace)), speech_sample_rate: 22050 }),
    }),
  );
  const j = (await r.json()) as { audios?: string[] };
  const b64 = j.audios?.[0];
  if (!b64) throw new Error('Sarvam sent no audio');
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}
