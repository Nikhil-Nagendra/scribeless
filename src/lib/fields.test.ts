import { describe, expect, it } from 'vitest';
import { cleanCandidate, cleanName, spelledName, spellCandidate, spellName } from './fields';

describe('cleanName (Indian languages)', () => {
  it.each([
    ['mera naam Sagar hai', 'Sagar'], ['मेरा नाम सागर है।', 'सागर'], ['मैं प्रिया हूँ', 'प्रिया'], ['main Priya hoon', 'Priya'],
    ['ನನ್ನ ಹೆಸರು ಸಾಗರ್', 'ಸಾಗರ್'], ['என் பெயர் கவிதா.', 'கவிதா'], ['నా పేరు రవి', 'రవి'], ['Namaste, my name is Asha Rao.', 'Asha Rao'],
  ])('%s -> %s', (raw, want) => expect(cleanName(raw)).toBe(want));
});

describe('spelledName', () => {
  it.each([
    ['S A G A R', 'Sagar'], ['s-a-g-a-r', 'Sagar'], ['es ay gee ay are', 'Sagar'], ['capital S a g a r', 'Sagar'],
    ['S. A. G. A. R.', 'Sagar'], ['A N N A', 'Anna'], ['A double N A', 'Anna'], ['R A V I space K U M A R', 'Ravi Kumar'],
    ['My name is S A G A R', 'Sagar'], ['एस ए जी ए आर', 'Sagar'], ['ಎಸ್ ಎ ಜಿ ಎ ಆರ್', 'Sagar'], ['ఎస్ ఎ జి ఎ ఆర్', 'Sagar'],
  ])('%s -> %s', (raw, want) => expect(spelledName(raw)).toBe(want));
  it('returns null when the name is not spelled', () => {
    expect(spelledName('Sagar')).toBeNull();
    expect(spelledName('Asha Rao')).toBeNull();
    expect(spelledName('')).toBeNull();
    expect(spelledName('my name is Sagar')).toBeNull();
  });
});

describe('cleanCandidate (Indian languages)', () => {
  it.each([
    ['१२३४', '1234'], ['೧೨೩', '123'], ['௧௨௩', '123'], ['౧౨౩', '123'], ['ek do teen', '123'], ['shunya paanch', '05'],
    ['एक दो तीन चार', '1234'], ['ondu eradu mooru', '123'], ['ಒಂದು ಎರಡು', '12'], ['onnu rendu moonu', '123'], ['ஒன்று இரண்டு', '12'],
    ['okati rendu moodu', '123'], ['ఒకటి రెండు', '12'], ['mera roll number ek do teen hai', '123'], ['मेरा रोल नंबर पांच छह है', '56'],
    ['डबल सात', '77'], ['A B double seven nine', 'AB779'],
  ])('%s -> %s', (raw, want) => expect(cleanCandidate(raw)).toBe(want));
});

describe('English digits written in Indian scripts', () => {
  it('reads them as digits', async () => {
    const { cleanCandidate } = await import('./fields');
    expect(cleanCandidate('वन टू थ्री फोर फाइव')).toBe('12345');
    expect(cleanCandidate('ಒನ್ ಟೂ ತ್ರೀ')).toBe('123');
    expect(cleanCandidate('వన్ టూ త్రీ')).toBe('123');
  });
});

describe('spellName (strict)', () => {
  it.each([
    ['S A G A R', 'Sagar'], ['S-A-G-A-R', 'Sagar'], ['S. A. G. A. R.', 'Sagar'], ['es ay gee ay are', 'Sagar'], ['capital S a g a r', 'Sagar'],
    ['A double N A', 'Anna'], ['R A V I space K U M A R', 'Ravi Kumar'], ['it is S A G A R', 'Sagar'], ['My name is S A G A R', 'Sagar'],
    ['SAGAR', 'Sagar'], ['SAGAR.', 'Sagar'], ['RAVI KUMAR', 'Ravi Kumar'], ['एस ए जी ए आर', 'Sagar'], ['ಎಸ್ ಎ ಜಿ ಎ ಆರ್', 'Sagar'],
    ['ஏ எஸ் ஏ', 'Asa'], ['ఎస్ ఎ జి ఎ ఆర్', 'Sagar'],
  ])('%s -> %s', (raw, want) => expect(spellName(raw)).toBe(want));
  it.each(['Sagar', 'Asha Rao', 'my name is Sagar', '', 'S', 'S.', 'Sagar K', 'sagar'])('rejects "%s"', (raw) => expect(spellName(raw)).toBeNull());
});

describe('spellCandidate (strict)', () => {
  it.each([
    ['1 2 3 4', '1234'], ['1234', '1234'], ['one two three A', '123A'], ['A B double seven nine', 'AB779'], ['ek do teen', '123'],
    ['ay bee one', 'AB1'], ['my roll number is 1 2 3', '123'], ['roll number is one two', '12'], ['mera roll number ek do teen hai', '123'],
    ['मेरा रोल नंबर पांच छह है', '56'], ['triple nine', '999'], ['double A', 'AA'], ['बी एक दो', 'B12'], ['ಒಂದು ಎರಡು ಬಿ', '12B'],
    ['ஒன்று இரண்டு', '12'], ['ఒకటి రెండు', '12'], ['१२३४', '1234'], ['1, 2, 3.', '123'], ['b 1', 'B1'], ['AB123', 'AB123'], ['2024CS015', '2024CS015'], ['A1 B2', 'A1B2'],
  ])('%s -> %s', (raw, want) => expect(spellCandidate(raw)).toBe(want));
  it.each(['हेलो', 'my name is Sagar', '', 'hello', 'one two banana', 'double', 'double hello', 'roll number'])('rejects "%s"', (raw) =>
    expect(spellCandidate(raw)).toBeNull(),
  );
});
