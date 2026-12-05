import { describe, expect, it } from 'vitest';
import { decodeWav, normalize, recordingFrom, trimSilence, Vad } from './recorder';
import { splitAtPauses } from './windows';

const RATE = 16000;
const tone = (sec: number, amp: number, rate = RATE) => Float32Array.from({ length: Math.round(sec * rate) }, (_, i) => amp * Math.sin((2 * Math.PI * 220 * i) / rate));
const join = (...parts: Float32Array[]) => {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
};

describe('recordingFrom edge cases', () => {
  it('handles empty audio', () => {
    const r = recordingFrom(new Float32Array(0));
    expect(r.pcm16k.length).toBe(0);
    expect(r.seconds).toBe(0);
    expect(r.speechSeconds).toBe(0);
  });

  it('handles audio shorter than one 20 ms frame without changing the WAV', async () => {
    const pcm = Float32Array.from({ length: 100 }, () => 0.1);
    const r = recordingFrom(pcm);
    expect(pcm[0]).toBeCloseTo(0.1);
    const { pcm: back } = decodeWav(await r.wav.arrayBuffer());
    expect(back[0]).toBeCloseTo(0.1, 3);
  });

  it('makes quiet speech louder for Whisper but keeps the WAV as recorded', async () => {
    const pcm = join(new Float32Array(RATE / 2), tone(1, 0.05), new Float32Array(RATE / 2));
    const r = recordingFrom(pcm);
    const peakIn = Math.max(...r.pcm16k.map(Math.abs));
    expect(peakIn).toBeGreaterThan(0.35);
    const { pcm: wav } = decodeWav(await r.wav.arrayBuffer());
    expect(Math.max(...wav.map(Math.abs))).toBeLessThan(0.06);
    expect(wav.length).toBe(pcm.length);
  });

  it('trims silence at both ends and keeps a short pad', () => {
    const pcm = join(new Float32Array(RATE), tone(1, 0.3), new Float32Array(RATE));
    const r = recordingFrom(pcm);
    expect(r.pcm16k.length / RATE).toBeGreaterThan(1);
    expect(r.pcm16k.length / RATE).toBeLessThan(1.6);
    expect(r.speechSeconds).toBeCloseTo(1, 1);
  });

  it('keeps continuous speech with no silence around it', () => {
    const pcm = tone(3, 0.3);
    const { trimmed, speechSeconds } = trimSilence(pcm, RATE);
    expect(trimmed.length).toBe(pcm.length);
    expect(speechSeconds).toBeGreaterThan(2.9);
  });

  it('gives nothing for pure silence (Whisper invents words from silence)', () => {
    expect(recordingFrom(new Float32Array(RATE * 2)).pcm16k.length).toBe(0);
  });
});

describe('normalize', () => {
  it('copies by default and changes the input only with inPlace', () => {
    const a = Float32Array.from([0.1, -0.1]);
    const b = normalize(a, 0.1);
    expect(b).not.toBe(a);
    expect(a[0]).toBeCloseTo(0.1);
    const c = normalize(a, 0.1, true);
    expect(c).toBe(a);
    expect(a[0]).toBeCloseTo(0.8);
  });
  it('never makes audio more than 8 times louder, and leaves loud audio alone', () => {
    expect(normalize(Float32Array.from([0.01]), 0.01)[0]).toBeCloseTo(0.08);
    const loud = Float32Array.from([0.7]);
    expect(normalize(loud, 0.7)).toBe(loud);
  });
});

describe('splitAtPauses edge cases', () => {
  it('gives no pieces for empty audio', () => {
    expect(splitAtPauses(new Float32Array(0), RATE, 10)).toEqual([]);
  });
  it('gives one piece for short audio', () => {
    expect(splitAtPauses(tone(5, 0.3), RATE, 10)).toHaveLength(1);
  });
  it('keeps every sample when it cuts, and keeps pieces at most the window long', () => {
    const a = join(tone(7, 0.3), new Float32Array(RATE / 4), tone(7, 0.3), new Float32Array(RATE / 4), tone(7, 0.3));
    const pieces = splitAtPauses(a, RATE, 10);
    expect(pieces.reduce((n, p) => n + p.length, 0)).toBe(a.length);
    for (const p of pieces) expect(p.length).toBeLessThanOrEqual(10 * RATE);
  });
});

describe('Vad at real frame sizes (1024 samples)', () => {
  // The worklet sends 1024 samples. At 44.1 kHz a frame is 23.2 ms, at 48 kHz 21.3 ms.
  for (const rate of [44100, 48000]) {
    it(`finds the start and the end of speech at ${rate} Hz`, () => {
      const frameMs = (1024 / rate) * 1000;
      const vad = new Vad(frameMs, 1000);
      const events: string[] = [];
      const push = (rms: number, ms: number) => {
        for (let t = 0; t < ms; t += frameMs) {
          const e = vad.push(rms);
          if (e) events.push(e);
        }
      };
      push(0.003, 500);
      push(0.1, 800);
      expect(events).toEqual(['start']);
      push(0.003, 900);
      expect(events).toEqual(['start']);
      push(0.003, 200);
      expect(events).toEqual(['start', 'end']);
    });
  }
});

describe('Vad strict mode (the app is speaking)', () => {
  const frameMs = (1024 / 48000) * 1000;
  const run = (vad: Vad, rms: number, ms: number) => {
    const ev: string[] = [];
    for (let t = 0; t < ms; t += frameMs) {
      const e = vad.push(rms);
      if (e) ev.push(e);
    }
    return ev;
  };

  it('ignores normal speech level while the app speaks (echo of its own voice)', () => {
    let speaking = true;
    const vad = new Vad(frameMs, 1000, 0.004, () => speaking);
    expect(run(vad, 0.03, 1000)).toEqual([]);
    speaking = false;
    expect(run(vad, 0.03, 200)).toEqual(['start']);
    expect(vad.startedStrict).toBe(false);
  });

  it('starts on a loud sound of 300 ms while the app speaks (the student talks over it)', () => {
    const vad = new Vad(frameMs, 1000, 0.004, () => true);
    expect(run(vad, 0.1, 250)).toEqual([]);
    expect(run(vad, 0.1, 100)).toEqual(['start']);
    expect(vad.startedStrict).toBe(true);
  });

  it('does not learn the app voice as room noise', () => {
    const vad = new Vad(frameMs, 1000, 0.004, () => true);
    run(vad, 0.04, 2000);
    expect(vad.floor).toBeCloseTo(0.004);
  });

  it('reads silenceMs again on each frame', () => {
    let pause = 5000;
    const vad = new Vad(frameMs, () => pause, 0.004);
    run(vad, 0.1, 200);
    expect(run(vad, 0.001, 1000)).toEqual([]);
    pause = 500;
    expect(run(vad, 0.001, 50)).toEqual(['end']);
  });
});
