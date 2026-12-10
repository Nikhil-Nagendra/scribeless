import { describe, expect, it } from 'vitest';
import { localizeLatin, transliterateWord } from './latin';
import { spellNumbers } from './numwords';
import { splitScripts } from '../voice/engine';

const say = (text: string, lang: 'hi' | 'kn' | 'ta' | 'te') => localizeLatin(spellNumbers(text, lang), lang);

describe('Latin text in Indian-language speech', () => {
  it('says option letters by their local names', () => {
    expect(say('A. ದೆಹಲಿ. B. ಮುಂಬೈ.', 'kn')).toBe('ಎ. ದೆಹಲಿ. ಬಿ. ಮುಂಬೈ.');
    expect(say('A. दिल्ली.', 'hi')).toBe('ए. दिल्ली.');
    expect(say('C. சென்னை.', 'ta')).toBe('சி. சென்னை.');
    expect(say('D. హైదరాబాద్.', 'te')).toBe('డి. హైదరాబాద్.');
  });
  it('reads a roll number with letters fully in the language', () => {
    expect(say('ನಿಮ್ಮ ರೋಲ್ ನಂಬರ್ 1, 2, A, 3.', 'kn')).toBe('ನಿಮ್ಮ ರೋಲ್ ನಂಬರ್ ಒಂದು, ಎರಡು, ಎ, ಮೂರು.');
  });
  it('writes a name by sound in the script of the language', () => {
    expect(transliterateWord('Asha', 'kn')).toBe('ಅಶ');
    expect(transliterateWord('Pranava', 'kn')).toBe('ಪ್ರನವ');
    expect(transliterateWord('Nikhil', 'kn')).toBe('ನಿಖಿಲ್');
    expect(transliterateWord('Nikhil', 'hi')).toBe('निखिल');
    expect(transliterateWord('Lakshmi', 'te')).toBe('లక్ష్మి');
    expect(transliterateWord('Ganesh', 'ta')).toBe('கநேஶ்');
    expect(transliterateWord('Lucy', 'kn')).toBe('ಲುಸೀ');
    expect(transliterateWord('Vijay', 'kn')).toBe('ವಿಜಯ್');
    expect(transliterateWord('Rao', 'kn')).toBe('ರಾವ್');
  });
  it('spells short capitals letter by letter', () => {
    expect(say('DNA', 'kn')).toBe('ಡಿ ಎನ್ ಎ');
  });
  it('leaves nothing for the English voice', () => {
    const text = say('ನಮಸ್ಕಾರ Asha Rao. ನಿಮ್ಮ ರೋಲ್ ನಂಬರ್ 1, 2, A, 3.\nA. x + 2 = 5. B. DNA.', 'kn');
    expect(splitScripts(text).filter((s) => !s.indic)).toEqual([]);
  });
  it('changes nothing in English', () => {
    expect(localizeLatin('Option A. Asha.', 'en')).toBe('Option A. Asha.');
  });
});
