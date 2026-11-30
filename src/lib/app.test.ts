import { describe, expect, it } from 'vitest';
import { matchCommand } from './commands';
import { parseExam } from '../exam/types';
import { SAMPLE_EXAM } from '../exam/sample';
import { trimSilence, encodeWav } from '../voice/recorder';

describe('voice commands', () => {
  it('matches a whole take only', () => {
    expect(matchCommand('Next question.')).toBe('next');
    expect(matchCommand('  read back! ')).toBe('read-answer');
    expect(matchCommand('Scribe, undo.')).toBe('undo');
    expect(matchCommand('Math mode')).toBe('math-mode');
    expect(matchCommand('The next question is hard.')).toBeNull();
    expect(matchCommand('I want to undo the change in the equation')).toBeNull();
    expect(matchCommand('')).toBeNull();
  });
});

describe('exam file check', () => {
  it('accepts the sample exam', () => {
    expect(parseExam(SAMPLE_EXAM).questions).toHaveLength(SAMPLE_EXAM.questions.length);
  });
  it('rejects bad files', () => {
    expect(() => parseExam(null)).toThrow();
    expect(() => parseExam({ title: 'x', questions: [] })).toThrow(/questions/);
    expect(() => parseExam({ title: 'x', durationMinutes: 9999, questions: [{ text: 'a' }] })).toThrow(/durationMinutes/);
    expect(() => parseExam({ title: 'x', questions: [{ id: 'a', text: 'a' }, { id: 'a', text: 'b' }] })).toThrow(/different/);
    expect(() => parseExam({ title: 'x', questions: [{ text: 'a'.repeat(6000) }] })).toThrow(/too long/);
  });
  it('makes safe ids', () => {
    const e = parseExam({ id: '../../etc', title: 'My Exam', questions: [{ id: '<script>', text: 'Hi' }] });
    expect(e.id).toBe('my-exam');
    expect(e.questions[0].id).toBe('q1');
  });
});

describe('audio preparation', () => {
  const rate = 16000;
  const tone = (sec: number, amp: number) => Float32Array.from({ length: rate * sec }, (_, i) => amp * Math.sin((2 * Math.PI * 220 * i) / rate));
  it('finds no speech in silence', () => {
    const r = trimSilence(new Float32Array(rate * 2), rate);
    expect(r.speechSeconds).toBe(0);
    expect(r.trimmed.length).toBe(0);
  });
  it('trims silence around speech', () => {
    const pcm = new Float32Array(rate * 3);
    pcm.set(tone(1, 0.3), rate);
    const r = trimSilence(pcm, rate);
    expect(r.speechSeconds).toBeGreaterThan(0.9);
    expect(r.trimmed.length).toBeLessThan(rate * 1.6);
    expect(r.trimmed.length).toBeGreaterThan(rate);
  });
  it('writes a valid WAV header', async () => {
    const wav = encodeWav(tone(0.1, 0.5), rate);
    const b = new Uint8Array(await wav.arrayBuffer());
    expect(String.fromCharCode(...b.slice(0, 4))).toBe('RIFF');
    expect(b.length).toBe(44 + rate * 0.1 * 2);
  });
});
