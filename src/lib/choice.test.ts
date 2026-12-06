import { describe, expect, it } from 'vitest';
import { matchChoice, matchOptionValue } from './options';

const SOIL = ['Alluvial soil', 'Black soil', 'Laterite soil', 'Desert soil'];
const LEADERS = ['Bhagat Singh', 'Subhas Chandra Bose', 'Mahatma Gandhi', 'Jawaharlal Nehru'];
const UNITS = ['Volt', 'Ohm', 'Ampere', 'Watt'];
const NUMS = ['13', '7', '26', '91'];
const TRIG = ['$0$', '$\\frac{1}{2}$', '$\\frac{\\sqrt{3}}{2}$', '$1$'];
const TRIG_SPOKEN = ['0', '1 by 2', 'root 3 by 2', '1'];
const HINDI = ['दौड़ता', 'मोहन', 'है', 'वह'];

describe('matchOptionValue: the student says the option itself', () => {
  it.each([
    ['Ohm', UNITS, 1],
    ['ohm.', UNITS, 1],
    ['The answer is Ampere', UNITS, 2],
    ['Black soil', SOIL, 1],
    ['I think it is black soil', SOIL, 1],
    ['black', SOIL, 1],
    ['Bose', LEADERS, 1],
    ['Subhas Bose', LEADERS, 1],
    ['Mahatma Gandhi', LEADERS, 2],
    ['seven', NUMS, 1],
    ['26', NUMS, 2],
    ['root 3 by 2', TRIG, 2],
    ['मोहन', HINDI, 1],
    ['Ohm, next', UNITS, 1],
    ['watt submit', UNITS, 3],
  ] as [string, string[], number][])('%j -> option %i', (said, opts, i) => {
    const spoken = opts === TRIG ? TRIG_SPOKEN : undefined;
    expect(matchOptionValue(said, opts, spoken)).toBe(i);
  });

  it.each([
    ['soil', SOIL],
    ['photosynthesis', UNITS],
    ['Ohm and Volt', UNITS],
    ['', UNITS],
    ['the volt is the unit of potential difference measured across a resistor', UNITS],
  ] as [string, string[]][])('%j -> no choice (never a guess)', (said, opts) => {
    expect(matchOptionValue(said, opts)).toBeNull();
  });
});

describe('matchChoice: letter, number or value', () => {
  it('takes a letter', () => {
    expect(matchChoice('option B', UNITS)).toEqual({ index: 1 });
    expect(matchChoice('बी', UNITS)).toEqual({ index: 1 });
    expect(matchChoice('C', UNITS)).toEqual({ index: 2 });
  });
  it('takes a value', () => {
    expect(matchChoice('Ampere', UNITS)).toEqual({ index: 2 });
  });
  it('takes a letter or value followed by next or submit', () => {
    expect(matchChoice('option B next', UNITS)).toEqual({ index: 1 });
    expect(matchChoice('Ampere, submit', UNITS)).toEqual({ index: 2 });
  });
  it('agrees when letter and value point to the same option', () => {
    expect(matchChoice('2', ['1', '2', '3', '4'])).toEqual({ index: 1 });
  });
  it('asks for the letter when a bare number can mean a position or a value', () => {
    // "1" is option A (position 1) and also option D (value 1).
    expect(matchChoice('1', TRIG, TRIG_SPOKEN)).toEqual({ ambiguous: true });
    expect(matchChoice('7', ['7', '13', '26', '91'].reverse())).toEqual({ index: 3 });
  });
  it('takes "option 1" as a position even when a value is 1', () => {
    expect(matchChoice('option 1', TRIG, TRIG_SPOKEN)).toEqual({ index: 0 });
    expect(matchChoice('option D', TRIG, TRIG_SPOKEN)).toEqual({ index: 3 });
  });
  it('takes an option said in full, with "and", "of" or "the" in it', () => {
    const AB = ['A only', 'B only', 'Both A and B', 'Neither A nor B'];
    const ABOVE = ['Mitochondria', 'Nucleus', 'All of the above', 'None of the above'];
    expect(matchChoice('both A and B', AB)).toEqual({ index: 2 });
    expect(matchChoice('Both A and B.', AB)).toEqual({ index: 2 });
    expect(matchChoice('B', AB)).toEqual({ index: 1 });
    expect(matchChoice('All of the above.', ABOVE)).toEqual({ index: 2 });
    expect(matchChoice('none of the above', ABOVE)).toEqual({ index: 3 });
  });
  it('gives null for an unclear reply', () => {
    expect(matchChoice('it is a cell', UNITS)).toBeNull();
  });
});

// From a real run (6 Dec 2026): the student said the position or the planet.
describe('choice by position or value, as Whisper writes it', () => {
  const PLANETS = ['Mercury', 'Venus', 'Mars', 'Jupiter'];
  it.each([
    ['Option C.', 2], ['Option three.', 2], ['Option 3.', 2], ['Option tree.', 2], ['Option free', 2], ['The third one', 2], ['Third option', 2],
    ['Option number three', 2], ['Option to', 1], ['Option for', 3], ['Mars', 2], ['Mars.', 2], ['It is Mars', 2], ['The answer is Mars', 2],
    ['First one', 0], ['Second one.', 1],
  ] as [string, number][])('%j -> option %i', (said, i) => expect(matchChoice(said, PLANETS)).toEqual({ index: i }));
});
