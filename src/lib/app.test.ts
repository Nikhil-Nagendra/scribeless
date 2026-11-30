import { describe, expect, it } from 'vitest';
import { matchCommand } from './commands';
import { cleanCandidate, cleanName } from './fields';
import { parseExam } from '../exam/types';
import { SAMPLE_EXAM } from '../exam/sample';
import { trimSilence, encodeWav } from '../voice/recorder';

describe('voice commands (Ctrl takes)', () => {
  const c = (t: string) => matchCommand(t)?.command ?? null;
  it('matches command phrases and Whisper variants', () => {
    expect(c('Next question.')).toBe('next');
    expect(c('Next.')).toBe('next');
    expect(c('Previous question')).toBe('previous');
    expect(c('Go back.')).toBe('previous');
    expect(c('Read the question again, please.')).toBe('read-question');
    expect(c('Repeat question')).toBe('read-question');
    expect(c('Read back.')).toBe('read-answer');
    expect(c('Read my answer')).toBe('read-answer');
    expect(c('Read last part')).toBe('read-last');
    expect(c('Undo.')).toBe('undo');
    expect(c('Delete that')).toBe('undo');
    expect(c('Put it back')).toBe('redo');
    expect(c('Maths mode')).toBe('math-mode');
    expect(c('Text mode.')).toBe('text-mode');
    expect(c('How much time is left?')).toBe('time');
    expect(c('Help')).toBe('help');
    expect(c('Play my recording')).toBe('play-audio');
    expect(c('End exam.')).toBe('finish');
    expect(c('Finish the test')).toBe('finish');
    expect(c('And exam.')).toBe('finish');
    expect(c('Stop the exam')).toBe('finish');
    expect(c('Yes.')).toBe('yes');
    expect(c('No')).toBe('no');
    expect(c('Stop.')).toBe('stop');
  });
  it('reads question numbers', () => {
    expect(matchCommand('Go to question 3')).toEqual({ command: 'goto', n: 3 });
    expect(matchCommand('Go to question five.')).toEqual({ command: 'goto', n: 5 });
    expect(matchCommand('Question two')).toEqual({ command: 'goto', n: 2 });
  });
  it('returns null for words that are not commands', () => {
    expect(c('The sky is blue')).toBeNull();
    expect(c('')).toBeNull();
  });
});

describe('form fields', () => {
  it('cleans a spoken name', () => {
    expect(cleanName('My name is Asha Rao.')).toBe('Asha Rao');
    expect(cleanName("I'm John Smith")).toBe('John Smith');
    expect(cleanName('Priya.')).toBe('Priya');
  });
  it('cleans a spoken candidate number', () => {
    expect(cleanCandidate('One two three four.')).toBe('1234');
    expect(cleanCandidate('My candidate number is 5 6 7 8')).toBe('5678');
    expect(cleanCandidate('A B double seven nine')).toBe('AB779');
    expect(cleanCandidate('2023-CS-14')).toBe('2023CS14');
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
