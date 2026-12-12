import { describe, expect, it } from 'vitest';
import { applySpokenPunctuation, endWithMark, onlySpokenMark } from './punctuation';

describe('applySpokenPunctuation', () => {
  it('changes English phrases to marks', () => {
    expect(applySpokenPunctuation('water boils at 100 degrees full stop it turns to steam')).toBe('water boils at 100 degrees. It turns to steam');
    expect(applySpokenPunctuation('first comma second')).toBe('first, second');
    expect(applySpokenPunctuation('is it hot question mark')).toBe('is it hot?');
    expect(applySpokenPunctuation('what a day exclamation mark')).toBe('what a day!');
  });

  it('keeps one mark when speech-to-text also wrote one', () => {
    expect(applySpokenPunctuation('Plants make food, comma, using light. Full stop.')).toBe('Plants make food, using light.');
    expect(applySpokenPunctuation('Is it hot? Question mark.')).toBe('Is it hot?');
  });

  it('keeps words about punctuation', () => {
    expect(applySpokenPunctuation('Put a comma after the name')).toBe('Put a comma after the name');
    expect(applySpokenPunctuation('the full stop ends a sentence')).toBe('the full stop ends a sentence');
  });

  it('does not touch other words', () => {
    expect(applySpokenPunctuation('The Mesozoic period. A new linear map.')).toBe('The Mesozoic period. A new linear map.');
    expect(applySpokenPunctuation('commander stopped')).toBe('commander stopped');
  });

  it('new paragraph is a new line inside the text only', () => {
    expect(applySpokenPunctuation('first point. new paragraph second point')).toBe('first point.\nSecond point');
    expect(applySpokenPunctuation('new paragraph second point new line')).toBe('second point');
  });

  it('works in Hindi, Kannada, Tamil and Telugu', () => {
    expect(applySpokenPunctuation('पानी उबलता है पूर्ण विराम भाप बनती है')).toBe('पानी उबलता है। भाप बनती है');
    expect(applySpokenPunctuation('ಸಸ್ಯಗಳು ಆಹಾರ ತಯಾರಿಸುತ್ತವೆ ಅಲ್ಪ ವಿರಾಮ ಬೆಳಕಿನಿಂದ ಪೂರ್ಣ ವಿರಾಮ')).toBe('ಸಸ್ಯಗಳು ಆಹಾರ ತಯಾರಿಸುತ್ತವೆ, ಬೆಳಕಿನಿಂದ.');
    expect(applySpokenPunctuation('நீர் கொதிக்கும் முற்றுப்புள்ளி')).toBe('நீர் கொதிக்கும்.');
    expect(applySpokenPunctuation('నీరు మరుగుతుంది ఫుల్ స్టాప్ కొత్త పేరా ఆవిరి')).toBe('నీరు మరుగుతుంది.\nఆవిరి');
    expect(applySpokenPunctuation('ಇದು ಏನು ಪ್ರಶ್ನಾರ್ಥಕ ಚಿಹ್ನೆ')).toBe('ಇದು ಏನು?');
  });

  it('a phrase inside a longer word is not a mark', () => {
    // "कॉमा" inside another word must stay.
    expect(applySpokenPunctuation('कॉमाल')).toBe('कॉमाल');
  });
});

describe('onlySpokenMark', () => {
  it('finds a take that is only punctuation', () => {
    expect(onlySpokenMark('Full stop.')).toBe('.');
    expect(onlySpokenMark('comma')).toBe(',');
    expect(onlySpokenMark('पूर्ण विराम')).toBe('।');
    expect(onlySpokenMark('ಪೂರ್ಣ ವಿರಾಮ')).toBe('.');
    expect(onlySpokenMark('New paragraph.')).toBe('\n');
  });

  it('is null for an answer', () => {
    expect(onlySpokenMark('water boils full stop')).toBeNull();
    expect(onlySpokenMark('hello')).toBeNull();
    expect(onlySpokenMark('')).toBeNull();
  });
});

describe('endWithMark', () => {
  it('adds or replaces the last mark', () => {
    expect(endWithMark('water boils', '.')).toBe('water boils.');
    expect(endWithMark('water boils.', '?')).toBe('water boils?');
    expect(endWithMark('पानी ', '।')).toBe('पानी।');
  });
});

describe('in the answer formatter', () => {
  it('prose gets marks, maths keeps "comma" as a symbol', async () => {
    const { formatTranscript } = await import('./math');
    const r = formatTranscript('the point is comma math open bracket 2 comma 3 close bracket end math full stop', 'text');
    expect(r.pieces[0]).toEqual({ kind: 'text', text: 'the point is,' });
    expect(r.pieces[1]).toMatchObject({ kind: 'math', latex: '(2, 3)' });
    expect(r.pieces[2]).toEqual({ kind: 'text', text: '.' });
    expect(formatTranscript('x comma y', 'math').pieces[0]).toMatchObject({ kind: 'math' });
  });

  it('new paragraph is an empty line in LaTeX', async () => {
    const { formatTranscript } = await import('./math');
    expect(formatTranscript('first new paragraph second', 'text').latex).toBe('first\n\nSecond');
  });
});
