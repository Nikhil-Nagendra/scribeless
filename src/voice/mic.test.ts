import { afterEach, describe, expect, it, vi } from 'vitest';
import { MicLostError, Recorder, audioConstraints, decodeWav, encodeWav, micProblem, recordingFrom, TARGET_RATE } from './recorder';
import { MicCheck, PROBLEM_TEXT, VERDICT_TEXT, micChoices, micLabel } from './miccheck';
import { MIC_MESSAGE } from './converse';
import { MESSAGES } from '../lib/i18n';

const err = (name: string) => Object.assign(new Error(name), { name });

describe('microphone problems', () => {
  it('sorts getUserMedia errors', () => {
    expect(micProblem(err('NotAllowedError'))).toBe('denied');
    expect(micProblem(err('SecurityError'))).toBe('denied');
    expect(micProblem(err('NotFoundError'))).toBe('missing');
    expect(micProblem(err('OverconstrainedError'))).toBe('missing');
    expect(micProblem(err('NotReadableError'))).toBe('busy');
    expect(micProblem(new MicLostError())).toBe('lost');
    expect(micProblem(new Error('x'))).toBe('other');
    expect(micProblem(null)).toBe('other');
  });
  it('has a spoken message in every language for every problem', () => {
    for (const key of Object.values(MIC_MESSAGE)) {
      for (const l of ['en', 'hi', 'kn', 'ta', 'te'] as const) expect(MESSAGES[l][key], `${l}.${key}`).toBeTruthy();
    }
    for (const p of ['denied', 'missing', 'busy', 'lost', 'other'] as const) expect(PROBLEM_TEXT[p]).toBeTruthy();
  });
  it('every spoken problem says the answers are saved', () => {
    for (const key of ['micDenied', 'micMissing', 'micLost', 'micBusy'] as const) expect(MESSAGES.en[key]).toContain('answers are saved');
  });
});

describe('microphone settings for dictation', () => {
  it('turns on echo cancellation, noise suppression and auto gain', () => {
    expect(audioConstraints()).toEqual({ channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true });
  });
  it('asks for the exact chosen device', () => {
    expect(audioConstraints('abc').deviceId).toEqual({ exact: 'abc' });
    expect(audioConstraints('').deviceId).toBeUndefined();
  });
});

describe('microphone list', () => {
  it('keeps real inputs only', () => {
    const list = [
      { kind: 'audioinput', deviceId: 'default', label: 'Default' },
      { kind: 'audioinput', deviceId: 'communications', label: 'Comms' },
      { kind: 'audiooutput', deviceId: 'spk', label: 'Speaker' },
      { kind: 'audioinput', deviceId: 'usb', label: 'USB headset' },
      { kind: 'audioinput', deviceId: '', label: '' },
    ];
    expect(micChoices(list).map((d) => d.deviceId)).toEqual(['usb']);
  });
  it('names a device before permission', () => {
    expect(micLabel({ deviceId: 'x', label: '' }, 1)).toBe('Microphone 2');
    expect(micLabel({ deviceId: 'x', label: 'USB' }, 0)).toBe('USB');
  });
});

describe('microphone test', () => {
  const run = (frames: [number, number][]) => {
    const c = new MicCheck(20);
    for (const [rms, peak] of frames) c.push(rms, peak);
    return c.verdict();
  };
  const many = (n: number, rms: number, peak: number) => Array.from({ length: n }, () => [rms, peak] as [number, number]);
  it('warns when nothing comes in', () => {
    expect(run(many(250, 0.001, 0.004))).toBe('silent');
    // A click is not speech.
    expect(run([...many(240, 0.001, 0.004), ...many(5, 0.2, 0.5)])).toBe('silent');
  });
  it('warns when the voice is very quiet', () => {
    expect(run([...many(100, 0.002, 0.01), ...many(50, 0.025, 0.1)])).toBe('quiet');
  });
  it('warns when the input clips', () => {
    expect(run([...many(100, 0.002, 0.01), ...many(50, 0.3, 1)])).toBe('clipping');
  });
  it('passes a normal voice', () => {
    expect(run([...many(100, 0.002, 0.01), ...many(50, 0.1, 0.6), ...many(1, 0.4, 0.99)])).toBe('ok');
  });
  it('has a message for each result', () => {
    for (const v of ['ok', 'silent', 'quiet', 'clipping'] as const) expect(VERDICT_TEXT[v]).toBeTruthy();
  });
});

describe('saved take audio', () => {
  it('reads back what encodeWav wrote', async () => {
    const pcm = new Float32Array(1600);
    for (let i = 0; i < pcm.length; i++) pcm[i] = Math.sin(i / 10) * 0.5;
    const wav = encodeWav(pcm, TARGET_RATE);
    const back = decodeWav(await wav.arrayBuffer());
    expect(back.rate).toBe(TARGET_RATE);
    expect(back.pcm.length).toBe(pcm.length);
    for (let i = 0; i < pcm.length; i += 97) expect(back.pcm[i]).toBeCloseTo(pcm[i], 3);
  });
  it('rejects a file that is not a WAV', () => {
    expect(() => decodeWav(new ArrayBuffer(10))).toThrow();
    expect(() => decodeWav(new TextEncoder().encode('x'.repeat(60)).buffer)).toThrow();
  });
  it('builds a take that speech-to-text can use', () => {
    const pcm = new Float32Array(TARGET_RATE * 2);
    for (let i = TARGET_RATE / 2; i < TARGET_RATE * 1.5; i++) pcm[i] = Math.sin(i / 8) * 0.1;
    const rec = recordingFrom(pcm);
    expect(rec.seconds).toBe(2);
    expect(rec.speechSeconds).toBeGreaterThan(0.8);
    expect(rec.pcm16k.length).toBeLessThan(pcm.length);
  });
});

describe('recorder opening', () => {
  afterEach(() => vi.unstubAllGlobals());
  const stream = { getAudioTracks: () => [], getTracks: () => [] } as unknown as MediaStream;

  it('falls back to the system default when the chosen microphone is missing', async () => {
    const getUserMedia = vi.fn().mockRejectedValueOnce(err('OverconstrainedError')).mockResolvedValueOnce(stream);
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
    const r = new Recorder();
    r.deviceId = 'usb';
    await expect((r as unknown as { getStream(): Promise<MediaStream> }).getStream()).resolves.toBe(stream);
    expect(r.usingFallback).toBe(true);
    expect(getUserMedia.mock.calls[0][0].audio.deviceId).toEqual({ exact: 'usb' });
    expect(getUserMedia.mock.calls[1][0].audio.deviceId).toBeUndefined();
  });

  it('does not fall back when permission is denied', async () => {
    const getUserMedia = vi.fn().mockRejectedValue(err('NotAllowedError'));
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
    const r = new Recorder();
    r.deviceId = 'usb';
    await expect((r as unknown as { getStream(): Promise<MediaStream> }).getStream()).rejects.toMatchObject({ name: 'NotAllowedError' });
    expect(getUserMedia).toHaveBeenCalledTimes(1);
  });

  it('waits for the microphone and retries when a device is plugged in', async () => {
    const listeners = new Set<() => void>();
    vi.stubGlobal('navigator', {
      mediaDevices: {
        addEventListener: (_: string, f: () => void) => listeners.add(f),
        removeEventListener: (_: string, f: () => void) => listeners.delete(f),
      },
    });
    const r = new Recorder();
    let tries = 0;
    r.init = vi.fn(async () => {
      tries++;
      if (tries < 3) throw err('NotFoundError');
    });
    const ac = new AbortController();
    const done = r.waitForMic(ac.signal, 60000);
    await vi.waitFor(() => expect(listeners.size).toBe(1));
    for (const f of [...listeners]) f(); // plug in
    await vi.waitFor(() => expect(tries).toBe(2));
    for (const f of [...listeners]) f(); // plug in again
    await done;
    expect(tries).toBe(3);
    expect(listeners.size).toBe(0);
  });

  it('stops waiting when cancelled', async () => {
    vi.stubGlobal('navigator', { mediaDevices: {} });
    const r = new Recorder();
    r.init = vi.fn(async () => {
      throw err('NotFoundError');
    });
    const ac = new AbortController();
    const done = r.waitForMic(ac.signal, 60000);
    ac.abort();
    await expect(done).rejects.toMatchObject({ name: 'AbortError' });
  });
});
