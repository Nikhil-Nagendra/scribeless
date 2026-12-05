// Turn-taking. The app speaks, then listens. The student speaks, then the app writes.
// Hands-free by default: a voice detector finds the start and the end of speech.
// The microphone listens all the time: also while the app speaks and while it writes. When the student
// talks over the voice, the voice stops and the take keeps the first words. A take that ends while the
// app is busy waits in a queue for the next hear().
// The keys are only a fallback: hold Space to force an answer take, hold Ctrl to force a command take.
import { earcons, getStt, live, recorder, speaker } from './instance';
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

export type TurnState = 'idle' | 'listening' | 'hearing' | 'writing' | 'speaking' | 'manual-answer' | 'manual-command' | 'mic-off';

type Waiter = { resolve: (h: Heard | null) => void; opts: HearOptions };

/** The listen that is open now. `heard` is true once the student started to speak in it. */
type Armed = { ac: AbortController; heard: boolean };

/** After the voice stops, keep the strict rule this long, so its last sound (echo) does not start a take. */
const ECHO_TAIL_MS = 300;

export class Turns {
  private waiter: Waiter | null = null;
  private armed: Armed | null = null;
  /** Cancels a wait for the microphone (ensureMic). */
  private micAc: AbortController | null = null;
  private manual: 'answer' | 'command' | null = null;
  /** Takes that ended while nobody waited (the app was speaking or writing). Oldest first. */
  private queued: { rec: Recording; kind?: 'answer' | 'command' }[] = [];
  private spoke = false;
  /** A take is being written now. Takes that end meanwhile wait in the queue. */
  private writing = false;
  /** The student spoke over the voice. Skip further speech until we listen. */
  private barged = false;
  /** The app is speaking now, or stopped less than ECHO_TAIL_MS ago. */
  private speaking = false;
  private quietAt = 0;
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

  /** True while only a loud, long sound may start a take (the app speaks, or just stopped). */
  private strict = () => this.speaking || performance.now() < this.quietAt;

  /** Speak, and remember to give the "listening" tick next time. */
  async say(text: string): Promise<void> {
    if (this.barged) return;
    this.onState?.('speaking');
    this.spoke = true;
    this.speaking = true;
    // Barge-in: keep listening while the voice speaks. A take that starts now stops the voice.
    // With barge-in off, close a listen that has heard nothing, so the app's voice is not recorded.
    if (live.settings.bargeIn) this.arm();
    else if (this.armed && !this.armed.heard) {
      this.armed.ac.abort();
      this.armed = null;
    }
    try {
      await speaker.say(text);
    } finally {
      this.speaking = false;
      this.quietAt = performance.now() + ECHO_TAIL_MS;
    }
    if (!this.armed?.heard) this.onState?.('idle');
  }

  /**
   * Open a listen if none is open. It stays open until a take ends, then the next one opens.
   * It never asks for the microphone itself (ensureMic speaks, and say() calls this).
   */
  private arm() {
    if (this.armed || this.manual || !recorder.isOpen || this.micLost) return;
    // Without barge-in, listen only while a hear() waits (the old turn-taking).
    if (!live.settings.bargeIn && !this.waiter) return;
    const a: Armed = { ac: new AbortController(), heard: false };
    this.armed = a;
    void this.listenOnce(a);
  }

  private async listenOnce(a: Armed) {
    let rec: Recording | null = null;
    try {
      rec = await recorder.listen({
        // Read on each frame, so a listen opened during the voice follows the next question's pause.
        silenceMs: () => this.waiter?.opts.silenceMs ?? live.settings.pauseMs,
        strict: this.strict,
        signal: a.ac.signal,
        onSpeechStart: () => {
          a.heard = true;
          if (this.speaking) {
            // The student talks over the voice: stop it and skip what the app still wanted to say.
            this.barged = true;
            speaker.stop();
          } else earcons.heard();
          this.onState?.('hearing');
        },
        onNoise: () => {
          if (!this.speaking) this.onState?.('listening');
        },
      });
    } catch (e) {
      if (this.armed === a) this.armed = null;
      // Unplugged before the student said anything: tell them, wait, and listen again.
      if (a.ac.signal.aborted) return;
      if (e instanceof MicLostError) {
        this.micLost = true;
        if (this.waiter) void this.startVad();
        return;
      }
      // Another error (the audio system refused). Try again soon, so a waiting hear() does not hang.
      console.warn('Listening failed; trying again', e);
      setTimeout(() => {
        if (this.waiter) void this.startVad();
      }, 500);
      return;
    }
    if (this.armed === a) this.armed = null;
    if (a.ac.signal.aborted || this.manual || !rec) return;
    if (this.waiter && !this.writing) await this.deliver(rec);
    else {
      this.queued.push({ rec });
      // Keep listening: the student may go on while the app is busy.
      this.arm();
    }
  }

  /** Wait for the student to speak. Resolves with the words, or null when cancelled or timed out. */
  hear(opts: HearOptions = {}): Promise<Heard | null> {
    this.dropWaiter();
    const barged = this.barged;
    this.barged = false;
    if (barged) this.spoke = false; // They are already talking: no "your turn" tone, no gap.
    return new Promise((resolve) => {
      const w: Waiter = { resolve, opts };
      this.waiter = w;
      if (opts.noSpeechMs) {
        setTimeout(() => {
          if (this.waiter === w && !this.armed?.heard && !this.queued.length) {
            this.waiter = null;
            this.onState?.('idle');
            w.resolve(null);
          }
        }, opts.noSpeechMs);
      }
      const q = this.queued.shift();
      if (q) void this.deliver(q.rec, q.kind);
      else if (!this.manual) void this.startVad();
    });
  }

  /** Ask a question aloud and wait for the answer. */
  async ask(text: string, opts: HearOptions = {}): Promise<Heard | null> {
    await this.say(text);
    return this.hear(opts);
  }

  /** The pending hear() resolves null. The open listen goes on. */
  private dropWaiter() {
    const w = this.waiter;
    this.waiter = null;
    w?.resolve(null);
  }

  /** Stop listening and waiting. The pending hear() resolves null, and queued takes are dropped. */
  cancel() {
    this.armed?.ac.abort();
    this.armed = null;
    this.micAc?.abort();
    this.micAc = null;
    this.queued = [];
    this.dropWaiter();
  }

  private async startVad() {
    const w = this.waiter;
    if (!w) return;
    if (!this.armed) {
      this.micAc?.abort();
      const ac = new AbortController();
      this.micAc = ac;
      if (!(await this.ensureMic(ac.signal)) || this.waiter !== w || ac.signal.aborted) return;
    }
    if (this.spoke && !this.armed?.heard) {
      this.spoke = false;
      // Short gap, so the end of our own voice is not heard as speech.
      await new Promise((r) => setTimeout(r, 200));
      if (this.waiter !== w) return;
      if (!this.armed?.heard) earcons.listening();
    }
    if (!this.armed?.heard) this.onState?.('listening');
    this.arm();
  }

  private async deliver(rec: Recording, forced?: 'answer' | 'command') {
    const w = this.waiter;
    if (!w) return;
    this.onState?.('writing');
    if (!forced) earcons.stop();
    // Listen while the app writes: speech-to-text can take several seconds without a graphics card.
    if (live.settings.bargeIn) this.arm();
    try {
      this.onTake?.(rec);
    } catch {
      /* saving is best effort */
    }
    let r: { text: string; ms: number; engine: string } | null = null;
    this.writing = true;
    try {
      r = await transcribe(rec, w.opts);
    } catch (e) {
      console.warn('Speech-to-text failed', e);
      earcons.error();
    } finally {
      this.writing = false;
    }
    if (this.waiter !== w) return;
    if (!r) {
      if (forced) {
        this.waiter = null;
        return w.resolve({ text: '', rec, ms: 0, forced, engine: '' });
      }
      // Noise, not words. A take that came meanwhile goes next; else listen again, silently.
      const q = this.queued.shift();
      if (q) return void this.deliver(q.rec, q.kind);
      return void this.startVad();
    }
    this.waiter = null;
    this.onHeard?.(r.text);
    if (!this.armed?.heard) this.onState?.('idle');
    w.resolve({ ...r, rec, forced });
  }

  /** Key down (Space = answer, Ctrl = command). Stops the voice and starts a forced take. */
  async keyDown(kind: 'answer' | 'command') {
    if (this.manual) return;
    speaker.stop();
    this.manual = kind;
    this.armed?.ac.abort();
    this.armed = null;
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
      // The microphone went away during the key take. Go back to hands-free listening.
      if (kind && this.waiter) void this.startVad();
      return;
    }
    const rec = await recorder.stop();
    this.manual = null;
    if (cancel) {
      if (this.waiter) void this.startVad();
      else this.arm();
      return;
    }
    earcons.stop();
    if (this.waiter && !this.writing) await this.deliver(rec, kind);
    else {
      this.queued.push({ rec, kind });
      this.arm();
    }
  }

  get manualKind() {
    return this.manual;
  }
}

export const turns = new Turns();
