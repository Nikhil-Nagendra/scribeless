import { describe, expect, it } from 'vitest';
import { isAffirmative, readReply } from './confirm';
import { spellName } from './fields';

const parse = spellName;
const kind = (t: string) => readReply(t, parse).kind;

describe('readReply yes', () => {
  it.each([
    'yes', 'Yes.', 'yeah', 'yep', 'okay', 'OK', 'o k', 'sure', 'correct', "that's right", 'that is right', 'it is right', 'all right',
    'go ahead', 'next', 'continue', 'carry on', 'of course', 'yes please', 'Yes, that is correct.', 'right, thank you', 'confirmed', 'absolutely',
    'हाँ', 'हां', 'जी', 'जी हाँ', 'हाँ जी', 'ठीक है', 'सही है', 'बिल्कुल', 'ओके', 'haan', 'theek hai', 'ji', 'अगला', 'हाँ, सही है।',
    'ಹೌದು', 'ಹೂಂ', 'ಸರಿ', 'ಸರಿ ಇದೆ', 'ಮುಂದೆ', 'ಓಕೆ', 'ಯೆಸ್',
    'ஆமாம்', 'ஆம்', 'சரி', 'அடுத்து', 'ஓகே', 'எஸ்',
    'అవును', 'సరే', 'సరైనది', 'తర్వాత', 'ఓకే', 'ఎస్', 'హా',
  ])('%s', (t) => expect(kind(t)).toBe('yes'));
});

describe('readReply no', () => {
  it.each([
    'no', 'nope', 'nah', 'wrong', 'incorrect', 'not correct', 'not right', "that's wrong", 'no it is wrong', 'No, change it', 'again',
    'नहीं', 'नही', 'गलत', 'ना', 'nahi', 'galat', 'नहीं, गलत है',
    'ಇಲ್ಲ', 'ಬೇಡ', 'ತಪ್ಪು',
    'இல்லை', 'தப்பு', 'வேண்டாம்',
    'కాదు', 'లేదు', 'తప్పు', 'వద్దు',
  ])('%s', (t) => expect(kind(t)).toBe('no'));
});

describe('readReply value', () => {
  it.each([
    ['S A G A R', 'Sagar'], ['SAGAR', 'Sagar'], ['एस ए जी ए आर', 'Sagar'], ['ಎಸ್ ಎ ಜಿ ಎ ಆರ್', 'Sagar'], ['ఎస్ ఎ జి ఎ ఆర్', 'Sagar'],
    ['R A V I space K U M A R', 'Ravi Kumar'],
  ])('%s -> %s', (t, v) => expect(readReply(t, parse)).toEqual({ kind: 'value', value: v }));
  it('does not turn spelled letters into yes', () => {
    expect(kind('S A G A R')).not.toBe('yes');
    expect(kind('जी ए')).toBe('value');
  });
  it('uses the given parser', () => {
    expect(readReply('one two', () => '12')).toEqual({ kind: 'value', value: '12' });
  });
});

describe('readReply unclear', () => {
  it.each(['', 'hmm', 'banana', 'what', 'ಏನು', 'என்ன', 'क्या', 'maybe later'])('"%s"', (t) => expect(kind(t)).toBe('unclear'));
  it('says yes to a short phrase with an affirm word', () => expect(kind('yes I think so')).toBe('yes'));
  it('does not say yes to a long phrase', () => expect(kind('well I was thinking that it was right more or less')).toBe('unclear'));
});

describe('isAffirmative', () => {
  it('is true only for yes', () => {
    expect(isAffirmative('okay')).toBe(true);
    expect(isAffirmative('जी')).toBe(true);
    expect(isAffirmative('no')).toBe(false);
    expect(isAffirmative('S A G A R')).toBe(false);
  });
});
