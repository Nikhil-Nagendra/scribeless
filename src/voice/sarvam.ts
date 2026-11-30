// Optional cloud speech from Sarvam AI (an Indian company). Off by default.
// The invigilator turns it on by pasting their own API key. The key stays on this device.
// When it is on, the student's audio goes to Sarvam's servers. The app says this clearly.
import type { Lang } from '../lib/i18n';
import { encodeWav } from './recorder';

const BASE = 'https://api.sarvam.ai';
const CODE: Record<Lang, string> = { en: 'en-IN', hi: 'hi-IN', kn: 'kn-IN', ta: 'ta-IN', te: 'te-IN' };

async function check(r: Response): Promise<Response> {
  if (r.ok) return r;
  if (r.status === 401 || r.status === 403) throw new Error('Sarvam rejected the API key');
  if (r.status === 402) throw new Error('Sarvam credits are used up');
  if (r.status === 429) throw new Error('Sarvam rate limit; try again');
  throw new Error(`Sarvam error ${r.status}`);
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
export async function sarvamSpeak(text: string, lang: Lang, key: string, pace = 1): Promise<ArrayBuffer> {
  const r = await check(
    await fetch(`${BASE}/text-to-speech`, {
      method: 'POST',
      headers: { 'api-subscription-key': key, 'content-type': 'application/json' },
      body: JSON.stringify({ text: text.slice(0, 2400), language_code: CODE[lang], model: 'bulbul:v3', speaker: 'priya', pace: Math.min(2, Math.max(0.5, pace)), speech_sample_rate: 22050 }),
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
