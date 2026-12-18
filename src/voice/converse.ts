// Turn-taking. The app speaks, then listens. The student speaks, then the app writes.
// Hands-free by default: a voice detector finds the start and the end of speech.
// The keys are only a fallback: hold Space to force an answer take, hold Ctrl to force a command take.
import { earcons, getStt, live, recorder, speaker, usesSarvam } from './instance';
import { sarvamTranscribe } from './sarvam';
import { MicLostError, micProblem, type MicProblem, type Recording } from './recorder';
import { SCRIPT_PROMPT } from './types';
import { t, type MsgKey } from '../lib/i18n';

/** What the student hears for each microphone problem. Each says what happened and what to do. */
export const MIC_MESSAGE: Record<MicProblem, MsgKey> = {
  denied: 'micDenied',
  missing: 'micMissing',
  busy: 'micBusy',
  lost: 'micLost',
  other: 'micMissing',
};

/** How often the problem is said again while the app waits for the microphone. */
const MIC_REPEAT_MS = 30000;

export interface Heard {
  text: string;
  rec: Recording;
  ms: number;
  /** Set when the student used a key: the take is surely an answer or surely a command. */
  forced?: 'answer' | 'command';
  engine: string;
  /** Part of the take could not be decoded cleanly. Some words may be missing. */
  unclear?: boolean;
  /** A short take decoded again with no context prompt, when that text is different. See promptEcho. */
  alt?: string;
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

const plainWords = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);

/**
 * True when a text was copied from the context prompt, not heard. Pure; tested.
 * Whisper gets the question and the last part as its prompt. On a short or quiet take it can write a bit of them
 * ("x", "1 x", "x equals 4.") in place of what was said ("remove that"), or in place of near-silence.
 * alt is the same audio decoded with no prompt. The text was copied when alt heard something else and either
 * - alt heard nothing (noise only), or
 * - the text is only one- or two-letter tokens ("x", "1 x"): too short to trust over alt.
 * A real "x" is heard as "x" in both decodes, so it is kept.
 */
export function promptEcho(text: string, alt: string | undefined): boolean {
  if (alt === undefined) return false;
  const ws = plainWords(text);
  const as = plainWords(alt);
  if (!ws.length || ws.join('') === as.join('')) return false;
  if (!as.length) return true;
  return ws.length <= 3 && ws.every((w) => w.length <= 2);
}

type Transcript = { text: string; ms: number; engine: string; unclear?: boolean; alt?: string };

/** Turn one recording into the exact words. */
export async function transcribe(rec: Recording, o: HearOptions = {}, signal?: AbortSignal): Promise<Transcript | null> {
  if (rec.speechSeconds < 0.2 || rec.pcm16k.length < 16000 * 0.25) return null;
  const s = live.settings;
  const t0 = performance.now();
  if (usesSarvam(s)) {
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
  const { text, ms, unclear, alt } = await stt.transcribe(rec.pcm16k.slice(), s.lang, prompt, signal);
  const c = cleanTranscript(text, rec.speechSeconds);
  // Keep the no-prompt text only when it is different. Noise there ("you") counts as hearing nothing.
  const a = alt === undefined ? undefined : (cleanTranscript(alt, rec.speechSeconds) ?? '');
  return c ? { text: c, ms, engine: stt.model ?? 'whisper', unclear, ...(a !== undefined && a !== c ? { alt: a } : {}) } : null;
}

export type TurnState = 'idle' | 'listening' | 'hearing' | 'writing' | 'speaking' | 'manual-answer' | 'manual-command' | 'mic-off';

type Waiter = { resolve: (h: Heard | null) => void; opts: HearOptions };
type Result = Transcript | null;

/** Speech-to-text of the take so far, started in a pause. Used only when nothing but silence came after it. */
type Early = { job: Promise<Result>; ac: AbortController; stale: boolean };

/** How long a pause must be before speech-to-text starts early: about a third of the pause that ends the take. */
export function earlyPauseMs(silenceMs: number): number {
  return Math.max(400, Math.round(silenceMs * 0.35));
}

class Turns {
  private waiter: Waiter | null = null;
  private vad: AbortController | null = null;
  private manual: 'answer' | 'command' | null = null;
  private queued: { rec: Recording; kind: 'answer' | 'command' } | null = null;
  private spoke = false;
  onState: ((s: TurnState) => void) | null = null;
  onHeard: ((text: string) => void) | null = null;
  /** A take ended and goes to speech-to-text now. Save its audio, so a crash does not lose it. */
  onTake: ((rec: Recording) => void) | null = null;
  /** Something the app said by itself (a microphone message). Screens show it in the conversation. */
  onNotice: ((text: string) => void) | null = null;
  /** The microphone problem now, or null when it works. */
  onMic: ((p: MicProblem | null) => void) | null = null;
  /** The open microphone went away. The next take first tells the student what happened. */
  private micLost = false;

  constructor() {
    recorder.onLost = () => {
      this.micLost = true;
    };
  }

  private async notice(key: MsgKey) {
    const text = t(live.settings.lang, key);
    this.onNotice?.(text);
    await this.say(text);
  }

  /**
   * Make sure the microphone is open before a take. When it is not, tell the student what happened
   * and what to do, wait until it works again, then say so. Returns false when cancelled.
   */
  private async ensureMic(signal: AbortSignal): Promise<boolean> {
    if (recorder.isOpen && !this.micLost) return true;
    try {
      await recorder.init();
    } catch (e) {
      return this.micDown(e, signal);
    }
    if (this.micLost) {
      this.micLost = false;
      // Unplugged, but another microphone opened at once.
      await this.notice(recorder.usingFallback ? 'micFallback' : 'micBack');
    }
    return !signal.aborted;
  }

  private async micDown(e: unknown, signal: AbortSignal): Promise<boolean> {
    let p = micProblem(e);
    if (this.micLost && (p === 'missing' || p === 'other')) p = 'lost';
    this.onMic?.(p);
    this.onState?.('mic-off');
    let opened = false;
    const wait = recorder.waitForMic(signal).then(
      () => void (opened = true),
      () => undefined,
    );
    while (!signal.aborted && !opened) {
      earcons.error();
      await this.notice(MIC_MESSAGE[p]);
      if (opened || signal.aborted) break;
      this.onState?.('mic-off');
      await Promise.race([wait, new Promise((r) => setTimeout(r, MIC_REPEAT_MS))]);
    }
    if (!opened) return false;
    this.micLost = false;
    this.onMic?.(null);
    await this.notice(recorder.usingFallback ? 'micFallback' : 'micBack');
    return !signal.aborted;
  }

  /** Speak, and remember to give the "listening" tick next time. */
  async say(text: string): Promise<void> {
    this.onState?.('speaking');
    this.spoke = true;
    await speaker.say(text);
    this.onState?.('idle');
  }

  /** Wait for the student to speak. Resolves with the words, or null when cancelled or timed out. */
  hear(opts: HearOptions = {}): Promise<Heard | null> {
    this.cancel();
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
    if (!(await this.ensureMic(ac.signal)) || this.waiter !== w || ac.signal.aborted) return;
    if (this.spoke) {
      this.spoke = false;
      // Short gap, so the end of our own voice is not heard as speech.
      await new Promise((r) => setTimeout(r, 200));
      if (ac.signal.aborted) return;
      earcons.listening();
    }
    this.onState?.('listening');
    let rec: Recording | null = null;
    const silenceMs = w.opts.silenceMs ?? live.settings.pauseMs;
    // Start speech-to-text in a pause, so the text is ready when the take ends.
    // Local models only: a cloud call costs money each time.
    let early: Early | null = null;
    const dropEarly = () => {
      if (!early) return;
      early.stale = true;
      early.ac.abort();
      early = null;
    };
    const local = !usesSarvam(live.settings);
    try {
      rec = await recorder.listen({
        silenceMs,
        noSpeechMs: w.opts.noSpeechMs ?? 0,
        signal: ac.signal,
        pauseMs: earlyPauseMs(silenceMs),
        onPause: local
          ? (snap) => {
              dropEarly();
              const eac = new AbortController();
              const job = snap.then((r) => transcribe(r, w.opts, eac.signal));
              job.catch(() => undefined);
              early = { job, ac: eac, stale: false };
            }
          : undefined,
        onResume: dropEarly,
        onSpeechStart: () => {
          earcons.heard();
          this.onState?.('hearing');
        },
        onNoise: () => this.onState?.('listening'),
      });
    } catch (e) {
      rec = null;
      // Unplugged before the student said anything: tell them, wait, and listen again.
      if (e instanceof MicLostError && !ac.signal.aborted && this.waiter === w) {
        this.micLost = true;
        if (this.vad === ac) this.vad = null;
        return void this.startVad();
      }
    }
    if (this.vad === ac) this.vad = null;
    const ready = early as Early | null;
    if (ac.signal.aborted || this.manual || this.waiter !== w || !rec) dropEarly();
    if (ac.signal.aborted || this.manual || this.waiter !== w) return;
    if (!rec) {
      // Timed out with no speech.
      this.waiter = null;
      this.onState?.('idle');
      return w.resolve(null);
    }
    await this.deliver(rec, undefined, ready && !ready.stale ? ready.job : undefined);
  }

  private async deliver(rec: Recording, forced?: 'answer' | 'command', early?: Promise<Result>) {
    const w = this.waiter;
    if (!w) return;
    this.onState?.('writing');
    if (!forced) earcons.stop();
    try {
      this.onTake?.(rec);
    } catch {
      /* saving is best effort */
    }
    let r: Result = null;
    try {
      // The early text covers the same speech: only silence came after it. If it failed, transcribe the take.
      const got = early ? await early.then((x) => ({ ok: true as const, x }), () => ({ ok: false as const, x: null })) : null;
      r = got?.ok ? got.x : await transcribe(rec, w.opts);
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
      recorder.onFull = () => void this.keyUp();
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
      // The microphone went away during the key take. Go back to hands-free listening.
      if (kind && this.waiter) void this.startVad();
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
