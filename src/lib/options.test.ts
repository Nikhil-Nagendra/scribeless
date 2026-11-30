import { describe, expect, it } from 'vitest';
import { matchOption, matchTrueFalse, optionLetter } from './options';

describe('matchOption', () => {
  it.each([
    ['Option B', 1], ['B.', 1], ['b', 1], ['bee', 1], ['Be.', 1], ['option two', 1], ['second option', 1], ['the answer is C', 2],
    ['A', 0], ['a.', 0], ['Option A.', 0], ['C is correct', 2], ['answer D', 3], ['I think it is B', 1], ['option 3', 2],
    ['सी', 2], ['ऑप्शन बी', 1], ['विकल्प ब', 1], ['ए', 0], ['डी', 3], ['विकल्प दो', 1],
    ['ಆಪ್ಷನ್ ಬಿ', 1], ['ಬಿ', 1], ['ಎ', 0], ['ಡಿ', 3],
    ['ஆப்ஷன் பி', 1], ['பி', 1], ['ஏ', 0], ['டி', 3],
    ['ఆప్షన్ బి', 1], ['బి', 1], ['ఎ', 0], ['డి', 3],
  ])('%s -> %i', (raw, i) => expect(matchOption(raw, 4)).toBe(i));
  it('returns null for sentences and out-of-range choices', () => {
    expect(matchOption('it is a cell', 4)).toBeNull();
    expect(matchOption('vitamin C', 4)).toBeNull();
    expect(matchOption('The answer is no', 4)).toBeNull();
    expect(matchOption('option E', 4)).toBeNull();
    expect(matchOption('option E', 5)).toBe(4);
    expect(matchOption('', 4)).toBeNull();
    expect(matchOption('option', 4)).toBeNull();
  });
  it('names letters', () => {
    expect(optionLetter(0)).toBe('A');
    expect(optionLetter(3)).toBe('D');
  });
});

describe('matchTrueFalse', () => {
  it.each([
    ['True', true], ['false.', false], ['It is true.', true], ['right', true], ['wrong', false], ['correct', true], ['incorrect', false],
    ['That is wrong', false], ['not true', false], ["It isn't true", false], ['not wrong', true],
    ['सही', true], ['गलत', false], ['ग़लत', false], ['सच', true], ['झूठ', false], ['सही है', true], ['सही नहीं है', false],
    ['ಸರಿ', true], ['ತಪ್ಪು', false], ['சரி', true], ['தவறு', false], ['ఒప్పు', true], ['తప్పు', false], ['సరైనది', true],
  ])('%s -> %s', (raw, v) => expect(matchTrueFalse(raw)).toBe(v));
  it('returns null when unclear', () => {
    expect(matchTrueFalse('It is true that plants need water')).toBeNull();
    expect(matchTrueFalse('true or false')).toBeNull();
    expect(matchTrueFalse('maybe')).toBeNull();
    expect(matchTrueFalse('')).toBeNull();
  });
});
