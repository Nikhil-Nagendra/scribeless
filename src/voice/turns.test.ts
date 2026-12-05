import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ListenOptions, Recording } from './recorder';

// Fakes for the shared voice parts. The test drives the microphone and the voice by hand.
const h = vi.hoisted(() => {
  type Listen = { opts: ListenOptions; resolve: (r: Recording | null) => void; done: boolean };
  const state = {
    listens: [] as Listen[],
    speaking: null as null | (() => void),
    spoken: [] as string[],
    stops: 0,
    texts: [] as string[],
    settings: { lang: 'en', bargeIn: true, pauseMs: 2000, sttEngine: 'local', sarvamKey: '' },
  };
  const recorder = {
    isOpen: true,
    onLost: null as null | (() => void),
    listen(opts: ListenOptions) {
      return new Promise<Recording | null>((resolve) => {
        const l: Listen = { opts, done: false, resolve: (r) => ((l.done = true), resolve(r)) };
        state.listens.push(l);
        opts.signal?.addEventListener('abort', () => l.resolve(null));
      });
    },
    init: async () => undefined,
  };
  const speaker = {
    say(text: string) {
      state.spoken.push(text);
      return new Promise<void>((r) => (state.speaking = r));
    },
    stop() {
      state.stops++;
      const r = state.speaking;
      state.speaking = null;
      r?.();
    },
  };
  const earcons = { listening() {}, heard() {}, stop() {}, error() {}, start() {}, command() {} };
  const stt = {
    model: 'fake',
    transcribe: async () => ({ text: state.texts.shift() ?? '', ms: 1 }),
  };
  return { state, recorder, speaker, earcons, stt };
});

vi.mock('./instance', () => ({
  recorder: h.recorder,
  speaker: h.speaker,
  earcons: h.earcons,
  getStt: () => h.stt,
  live: { settings: h.state.settings },
}));

const { Turns } = await import('./converse');

const tick = async (n = 5) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0));
};
const rec = (): Recording => ({ pcm16k: new Float32Array(16000), wav: new Blob(), seconds: 1, speechSeconds: 1, peak: 0.5 });
const open = () => h.state.listens.filter((l) => !l.done);
const lastListen = () => open().at(-1)!;

beforeEach(() => {
  h.state.listens = [];
  h.state.spoken = [];
  h.state.stops = 0;
  h.state.texts = [];
  h.state.speaking = null;
  h.state.settings.bargeIn = true;
});

describe('Turns: always listening', () => {
  it('listens while the app speaks, and stops the voice when the student talks over it', async () => {
    const t = new Turns();
    const said = t.say('Question 1. Name the unit of resistance.');
    await tick();
    const l = lastListen();
    expect(l).toBeDefined();
    // While the voice speaks, only a loud, long sound may start a take.
    expect(l.opts.strict!()).toBe(true);
    l.opts.onSpeechStart!();
    expect(h.state.stops).toBe(1);
    await said;
    // The app skips what it still wanted to say.
    await t.say('Options are A, B, C, D.');
    expect(h.state.spoken).toHaveLength(1);
    // The take ends; the next hear() gets it, with its first words.
    h.state.texts.push('Ohm');
    const heard = t.hear();
    l.resolve(rec());
    expect((await heard)?.text).toBe('Ohm');
  });

  it('keeps a take that ends while nobody waits, and gives it to the next hear()', async () => {
    const t = new Turns();
    const said = t.say('I wrote: the force is constant.');
    await tick();
    const l = lastListen();
    l.opts.onSpeechStart!();
    l.resolve(rec());
    await said;
    await tick();
    h.state.texts.push('next question');
    expect((await t.hear())?.text).toBe('next question');
  });

  it('listens while the app writes, so speech during speech-to-text is not lost', async () => {
    const t = new Turns();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const slow = h.stt.transcribe;
    h.stt.transcribe = async () => {
      await gate;
      return { text: 'first part', ms: 1 };
    };
    const first = t.hear();
    await tick();
    lastListen().resolve(rec());
    await tick();
    // The first take is being written. A new listen is already open.
    const during = lastListen();
    expect(during).toBeDefined();
    during.opts.onSpeechStart!();
    during.resolve(rec());
    release();
    expect((await first)?.text).toBe('first part');
    h.stt.transcribe = slow;
    h.state.texts.push('second part');
    expect((await t.hear())?.text).toBe('second part');
  });

  it('follows the pause of the question that waits now (silenceMs is read on each frame)', async () => {
    const t = new Turns();
    void t.say('Say yes or no.');
    await tick();
    const l = lastListen();
    const silence = l.opts.silenceMs as () => number;
    expect(silence()).toBe(2000);
    h.speaker.stop();
    await tick();
    void t.hear({ silenceMs: 1200 });
    await tick();
    expect(silence()).toBe(1200);
  });

  it('with barge-in off, does not listen while the app speaks', async () => {
    h.state.settings.bargeIn = false;
    const t = new Turns();
    const said = t.say('Question 2.');
    await tick();
    expect(open()).toHaveLength(0);
    h.speaker.stop();
    await said;
    void t.hear();
    await new Promise((r) => setTimeout(r, 250));
    expect(open()).toHaveLength(1);
  });

  it('drops queued takes on cancel, so a new screen does not get an old take', async () => {
    const t = new Turns();
    void t.say('Hello');
    await tick();
    const l = lastListen();
    l.opts.onSpeechStart!();
    l.resolve(rec());
    await tick();
    t.cancel();
    expect(open()).toHaveLength(0);
    h.state.texts.push('fresh');
    let done = false;
    const heard = t.hear().then((x) => ((done = true), x));
    await new Promise((r) => setTimeout(r, 250));
    // No old take was given: hear() still waits for a new one.
    expect(done).toBe(false);
    lastListen().resolve(rec());
    expect((await heard)?.text).toBe('fresh');
  });

  it('noise that gives no words: listens again and keeps waiting', async () => {
    const t = new Turns();
    const heard = t.hear();
    await tick();
    h.state.texts.push(''); // speech-to-text found no words
    lastListen().resolve(rec());
    await tick();
    h.state.texts.push('true');
    lastListen().resolve(rec());
    expect((await heard)?.text).toBe('true');
  });
});
