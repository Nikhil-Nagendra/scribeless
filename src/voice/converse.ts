// Turn-taking. The app speaks, then listens. The student speaks, then the app writes.
// Hands-free by default: a voice detector finds the start and the end of speech.
// The keys are only a fallback: hold Space to force an answer take, hold Ctrl to force a command take.
import { earcons, getStt, live, recorder, speaker } from './instance';
import { sarvamTranscribe } from './sarvam';
import type { Recording } from './recorder';
import { SCRIPT_PROMPT } from './types';

export interface Heard {
  text: string;
  rec: Recording;
  ms: number;
  /** Set when the student used a key: the take is surely an answer or surely a command. */
  forced?: 'answer' | 'command';
  engine: string;
}

export interface HearOptions {
  /** Context for speech-to-text: the question, names, subject words. Never written in the answer. */
  prompt?: string;
  /** Words Sarvam should spell exactly (names, subject terms). */
  keyterms?: string[];
  silenceMs?: number;
  /** Give up after this time with no speech (resolve null). 0 = wait. */
  noSpeechMs?: number;
}

// Whisper sometimes invents these from noise. They are never real exam answers on their own.
const HALLUCINATIONS = /^(you|thank you\.?|thanks\.?|thank you for watching\.?|thanks for watching!?|bye\.?|subtitles by.*|\.+|okay\.?)$/i;

/** Clean speech-to-text output. Return null when there is no real speech. Pure; tested. */
export function cleanTranscript(text: string, seconds: number): string | null {
  const clean = text
    .replace(/\[[^\]]*\]|\([^)]*(music|silence|blank|noise|applause|laugh)[^)]*\)|\*[^*]*\*/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean || !/[\p{L}\p{N}]/u.test(clean)) return null;
  // A long text from a very short sound is a hallucination.
  if (seconds < 1 && clean.split(' ').length > 8) return null;
  if (HALLUCINATIONS.test(clean) && seconds < 1.2) return null;
  return clean;
}

/** Turn one recording into the exact words. */
export async function transcribe(rec: Recording, o: HearOptions = {}): Promise<{ text: string; ms: number; engine: string } | null> {
  if (rec.speechSeconds < 0.2 || rec.pcm16k.length < 16000 * 0.25) return null;
  const s = live.settings;
  const t0 = performance.now();
  if (s.sttEngine === 'sarvam' && s.sarvamKey) {
    try {
      const text = await sarvamTranscribe(rec.pcm16k, s.lang, s.sarvamKey, o.keyterms);
      const c = cleanTranscript(text, rec.speechSeconds);
      return c ? { text: c, ms: Math.round(performance.now() - t0), engine: 'sarvam saaras:v4' } : null;
    } catch (e) {
      console.warn('Sarvam failed; using local Whisper', e);
    }
  }
  const stt = getStt();
  const prompt = `${SCRIPT_PROMPT[s.lang]} ${o.prompt ?? ''}`.trim() || undefined;
  const { text, ms } = await stt.transcribe(rec.pcm16k.slice(), s.lang, prompt);
  const c = cleanTranscript(text, rec.speechSeconds);
  return c ? { text: c, ms, engine: stt.model ?? 'whisper' } : null;
}

type Waiter = { resolve: (h: Heard | null) => void; opts: HearOptions };

class Turns {
  private waiter: Waiter | null = null;
  private vad: AbortController | null = null;
  private manual: 'answer' | 'command' | null = null;
  private queued: { rec: Recording; kind: 'answer' | 'command' } | null = null;
  private spoke = false;
  /** The student spoke over the voice. Skip further speech until we listen. */
  private barged = false;
  onState: ((s: 'idle' | 'listening' | 'hearing' | 'writing' | 'speaking' | 'manual-answer' | 'manual-command') => void) | null = null;
  onHeard: ((text: string) => void) | null = null;

  /** Speak, and remember to give the "listening" tick next time. */
  async say(text: string): Promise<void> {
    if (this.barged) return;
    this.onState?.('speaking');
    this.spoke = true;
    // Barge-in: if the student starts talking, stop the voice and listen to them.
    const ac = new AbortController();
    if (live.settings.bargeIn) {
      recorder.watch({
        signal: ac.signal,
        onLoud: () => {
          this.barged = true;
          speaker.stop();
        },
      });
    }
    await speaker.say(text);
    ac.abort();
    this.onState?.('idle');
  }

  /** Wait for the student to speak. Resolves with the words, or null when cancelled or timed out. */
  hear(opts: HearOptions = {}): Promise<Heard | null> {
    this.cancel();
    const barged = this.barged;
    this.barged = false;
    if (barged) this.spoke = false; // They are already talking: no "your turn" tone, no gap.
    return new Promise((resolve) => {
      this.waiter = { resolve, opts };
      if (this.queued) {
        const q = this.queued;
        this.queued = null;
        void this.deliver(q.rec, q.kind);
      } else if (!this.manual) void this.startVad();
    });
  }

  /** Ask a question aloud and wait for the answer. */
  async ask(text: string, opts: HearOptions = {}): Promise<Heard | null> {
    await this.say(text);
    return this.hear(opts);
  }

  /** Stop waiting. The pending hear() resolves null. */
  cancel() {
    this.vad?.abort();
    this.vad = null;
    const w = this.waiter;
    this.waiter = null;
    w?.resolve(null);
  }

  private async startVad() {
    const w = this.waiter;
    if (!w) return;
    const ac = new AbortController();
    this.vad = ac;
    if (this.spoke) {
      this.spoke = false;
      // Short gap, so the end of our own voice is not heard as speech.
      await new Promise((r) => setTimeout(r, 200));
      if (ac.signal.aborted) return;
      earcons.listening();
    }
    this.onState?.('listening');
    let rec: Recording | null = null;
    try {
      rec = await recorder.listen({
        silenceMs: w.opts.silenceMs ?? live.settings.pauseMs,
        noSpeechMs: w.opts.noSpeechMs ?? 0,
        signal: ac.signal,
        onSpeechStart: () => {
          earcons.heard();
          this.onState?.('hearing');
        },
        onNoise: () => this.onState?.('listening'),
      });
    } catch {
      rec = null;
    }
    if (this.vad === ac) this.vad = null;
    if (ac.signal.aborted || this.manual || this.waiter !== w) return;
    if (!rec) {
      // Timed out with no speech.
      this.waiter = null;
      this.onState?.('idle');
      return w.resolve(null);
    }
    await this.deliver(rec);
  }

  private async deliver(rec: Recording, forced?: 'answer' | 'command') {
    const w = this.waiter;
    if (!w) return;
    this.onState?.('writing');
    if (!forced) earcons.stop();
    let r: { text: string; ms: number; engine: string } | null = null;
    try {
      r = await transcribe(rec, w.opts);
    } catch (e) {
      console.warn('Speech-to-text failed', e);
      earcons.error();
    }
    if (this.waiter !== w) return;
    if (!r) {
      if (forced) {
        this.waiter = null;
        return w.resolve({ text: '', rec, ms: 0, forced, engine: '' });
      }
      // Noise, not words. Listen again, silently.
      return void this.startVad();
    }
    this.waiter = null;
    this.onHeard?.(r.text);
    this.onState?.('idle');
    w.resolve({ ...r, rec, forced });
  }

  /** Key down (Space = answer, Ctrl = command). Stops the voice and starts a forced take. */
  async keyDown(kind: 'answer' | 'command') {
    if (this.manual) return;
    speaker.stop();
    this.manual = kind;
    this.vad?.abort();
    this.vad = null;
    try {
      await recorder.start();
      if (kind === 'command') earcons.command();
      else earcons.start();
      this.onState?.(kind === 'command' ? 'manual-command' : 'manual-answer');
    } catch {
      this.manual = null;
      earcons.error();
    }
  }

  async keyUp(cancel = false) {
    const kind = this.manual;
    if (!kind || !recorder.recording) {
      this.manual = null;
      return;
    }
    const rec = await recorder.stop();
    this.manual = null;
    if (cancel) {
      if (this.waiter) void this.startVad();
      return;
    }
    earcons.stop();
    if (this.waiter) await this.deliver(rec, kind);
    else this.queued = { rec, kind };
  }

  get manualKind() {
    return this.manual;
  }
}

export const turns = new Turns();
