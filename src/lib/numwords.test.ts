import { describe, expect, it } from 'vitest';
import { numberToWords, spellNumbers } from './numwords';

describe('numberToWords', () => {
  it.each([
    [0, 'शून्य'], [7, 'सात'], [15, 'पंद्रह'], [47, 'सैंतालीस'], [99, 'निन्यानबे'], [100, 'एक सौ'], [105, 'एक सौ पाँच'],
    [1000, 'एक हज़ार'], [1947, 'एक हज़ार नौ सौ सैंतालीस'], [100000, 'एक लाख'], [2500000, 'पच्चीस लाख'], [10000000, 'एक करोड़'],
  ])('hi %i', (n, w) => expect(numberToWords(n, 'hi')).toBe(w));

  it.each([
    [2, 'ಎರಡು'], [19, 'ಹತ್ತೊಂಬತ್ತು'], [20, 'ಇಪ್ಪತ್ತು'], [21, 'ಇಪ್ಪತ್ತೊಂದು'], [22, 'ಇಪ್ಪತ್ತೆರಡು'], [23, 'ಇಪ್ಪತ್ತಮೂರು'], [25, 'ಇಪ್ಪತ್ತೈದು'],
    [26, 'ಇಪ್ಪತ್ತಾರು'], [27, 'ಇಪ್ಪತ್ತೇಳು'], [47, 'ನಲವತ್ತೇಳು'], [99, 'ತೊಂಬತ್ತೊಂಬತ್ತು'], [100, 'ನೂರು'], [105, 'ನೂರ ಐದು'],
    [300, 'ಮುನ್ನೂರು'], [1000, 'ಸಾವಿರ'], [1947, 'ಸಾವಿರದ ಒಂಬೈನೂರ ನಲವತ್ತೇಳು'], [2000, 'ಎರಡು ಸಾವಿರ'],
  ])('kn %i', (n, w) => expect(numberToWords(n, 'kn')).toBe(w));

  it.each([
    [3, 'மூன்று'], [12, 'பன்னிரண்டு'], [20, 'இருபது'], [21, 'இருபத்தொன்று'], [22, 'இருபத்திரண்டு'], [23, 'இருபத்துமூன்று'], [25, 'இருபத்தைந்து'],
    [47, 'நாற்பத்தேழு'], [91, 'தொண்ணூற்றொன்று'], [93, 'தொண்ணூற்றுமூன்று'], [100, 'நூறு'], [101, 'நூற்று ஒன்று'], [250, 'இருநூற்று ஐம்பது'],
    [900, 'தொள்ளாயிரம்'], [1000, 'ஆயிரம்'], [1947, 'ஆயிரத்து தொள்ளாயிரத்து நாற்பத்தேழு'], [2000, 'இரண்டாயிரம்'],
  ])('ta %i', (n, w) => expect(numberToWords(n, 'ta')).toBe(w));

  it.each([
    [1, 'ఒకటి'], [15, 'పదిహేను'], [21, 'ఇరవై ఒకటి'], [47, 'నలభై ఏడు'], [100, 'వంద'], [101, 'నూట ఒకటి'], [200, 'రెండు వందలు'],
    [250, 'రెండు వందల యాభై'], [1000, 'వెయ్యి'], [1947, 'వెయ్యి తొమ్మిది వందల నలభై ఏడు'], [2000, 'రెండు వేలు'], [2500, 'రెండు వేల ఐదు వందలు'],
  ])('te %i', (n, w) => expect(numberToWords(n, 'te')).toBe(w));
});

describe('spellNumbers', () => {
  it('writes digits in the sentence language', () => {
    expect(spellNumbers('प्रश्न 2, कुल 7 में से।', 'hi')).toBe('प्रश्न दो, कुल सात में से।');
    expect(spellNumbers('ಪ್ರಶ್ನೆ 2 / 7.', 'kn')).toBe('ಪ್ರಶ್ನೆ ಎರಡು / ಏಳು.');
    expect(spellNumbers('3.5 மீட்டர்', 'ta')).toBe('மூன்று புள்ளி ஐந்து மீட்டர்');
    expect(spellNumbers('50% మార్కులు', 'te')).toBe('యాభై శాతం మార్కులు');
    expect(spellNumbers('1,00,000 रुपये', 'hi')).toBe('एक लाख रुपये');
    expect(spellNumbers('2x + 3', 'hi')).toBe('दो x + तीन');
  });
  it('joins an ordinal ending to the number', () => {
    expect(spellNumbers('10ನೇ ತರಗತಿ', 'kn')).toBe('ಹತ್ತನೇ ತರಗತಿ');
    expect(spellNumbers('10వ తరగతి', 'te')).toBe('పదవ తరగతి');
    expect(spellNumbers('5వ ప్రశ్న', 'te')).toBe('ఐదవ ప్రశ్న');
    expect(spellNumbers('10ஆம் வகுப்பு', 'ta')).toBe('பத்தாம் வகுப்பு');
    expect(spellNumbers('कक्षा 10वीं', 'hi')).toBe('कक्षा दसवीं');
  });
  it('keeps a Kannada case ending on the number', () => {
    expect(spellNumbers('150 ರಿಂದ 200 ಪದಗಳಲ್ಲಿ', 'kn')).toBe('ನೂರ ಐವತ್ತರಿಂದ ಇನ್ನೂರು ಪದಗಳಲ್ಲಿ');
    expect(spellNumbers('150ರಿಂದ', 'kn')).toBe('ನೂರ ಐವತ್ತರಿಂದ');
  });
  it('uses the Telugu form before a noun', () => {
    expect(spellNumbers('150 నుండి 200 పదాలలో', 'te')).toBe('నూట యాభై నుండి రెండు వందల పదాలలో');
    expect(spellNumbers('2000 రూపాయలు', 'te')).toBe('రెండు వేల రూపాయలు');
    expect(spellNumbers('మొత్తం 200.', 'te')).toBe('మొత్తం రెండు వందలు.');
  });
  it('leaves English alone', () => expect(spellNumbers('Question 2 of 7.', 'en')).toBe('Question 2 of 7.'));
});
