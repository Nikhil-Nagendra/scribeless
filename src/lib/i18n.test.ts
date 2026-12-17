import { describe, expect, it } from 'vitest';
import { LANGS, MESSAGES, langInfo, matchLanguage, scriptOf, t, timeOfDay, type Lang, type MsgKey } from './i18n';

const LANG_CODES: Lang[] = ['en', 'hi', 'kn', 'ta', 'te'];

describe('languages', () => {
  it('lists five languages with speech tags', () => {
    expect(LANGS.map((l) => l.code)).toEqual(LANG_CODES);
    expect(langInfo('kn')).toMatchObject({ name: 'Kannada', native: 'ಕನ್ನಡ', bcp47: 'kn-IN', whisper: 'kn' });
    expect(langInfo('hi').bcp47).toBe('hi-IN');
  });
});

describe('message tables', () => {
  const keys = Object.keys(MESSAGES.en) as MsgKey[];
  it('has every key in every language, not empty', () => {
    for (const l of LANG_CODES) {
      for (const k of keys) expect(MESSAGES[l][k], `${l}.${k}`).toBeTruthy();
      expect(Object.keys(MESSAGES[l]).sort()).toEqual([...keys].sort());
    }
  });
  it('keeps the same {variables} in every language', () => {
    const vars = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');
    for (const l of LANG_CODES) for (const k of keys) expect(vars(MESSAGES[l][k] ?? ''), `${l}.${k}`).toBe(vars(MESSAGES.en[k] ?? ''));
  });
  it('writes Indian-language tables in their own script', () => {
    const want = { hi: 'devanagari', kn: 'kannada', ta: 'tamil', te: 'telugu' } as const;
    for (const [l, s] of Object.entries(want)) expect(scriptOf(MESSAGES[l as Lang].welcome ?? '')).toBe(s);
  });
  it('fills in variables', () => {
    expect(t('en', 'questionIntro', { n: 2, total: 10 })).toBe('Question 2 of 10.');
    expect(t('en', 'thanks', { name: 'Asha' })).toBe('Thank you, Asha.');
    expect(t('hi', 'questionIntro', { n: 2, total: 10 })).toBe('10 में से प्रश्न 2।');
    expect(t('en', 'unansweredList', { answered: 3, total: 5, list: 'question 4' })).toContain('3 of 5');
  });
  it('falls back to English for a missing key', () => {
    const saved = MESSAGES.ta.ready;
    delete MESSAGES.ta.ready;
    expect(t('ta', 'ready')).toBe('The voice is ready.');
    MESSAGES.ta.ready = saved;
  });
});

describe('matchLanguage', () => {
  it.each([
    ['Hindi', 'hi'], ['हिंदी', 'hi'], ['हिन्दी', 'hi'], ['hindi mein', 'hi'], ['हिंदी में।', 'hi'], ['இந்தியில்', 'hi'],
    ['ಕನ್ನಡ', 'kn'], ['Kannada please', 'kn'], ['Canada.', 'kn'], ['kannad', 'kn'], ['ಕನ್ನಡದಲ್ಲಿ', 'kn'],
    ['தமிழ்', 'ta'], ['Tamil', 'ta'], ['தமிழில்', 'ta'], ['thamizh', 'ta'],
    ['తెలుగు', 'te'], ['Telugu', 'te'], ['Telegu', 'te'], ['తెలుగులో', 'te'],
    ['English', 'en'], ['इंग्लिश', 'en'], ['angrezi', 'en'], ['अंग्रेज़ी', 'en'], ['ஆங்கிலம்', 'en'], ['ఇంగ్లీష్', 'en'],
  ])('%s -> %s', (raw, lang) => expect(matchLanguage(raw)).toBe(lang));
  it('returns null when there is no language', () => {
    expect(matchLanguage('I do not know')).toBeNull();
    expect(matchLanguage('')).toBeNull();
    expect(matchLanguage('இந்தியா')).toBeNull();
  });
});

describe('scriptOf', () => {
  it('finds the main script', () => {
    expect(scriptOf('Hello world')).toBe('latin');
    expect(scriptOf('नमस्ते दुनिया')).toBe('devanagari');
    expect(scriptOf('ನಮಸ್ಕಾರ')).toBe('kannada');
    expect(scriptOf('வணக்கம்')).toBe('tamil');
    expect(scriptOf('నమస్కారం')).toBe('telugu');
    expect(scriptOf('नेक्स्ट क्वेश्चन ok')).toBe('devanagari');
    expect(scriptOf('123 ...')).toBe('other');
    expect(scriptOf('Привет')).toBe('other');
  });
});

describe('greeting', () => {
  it('picks the time of day', () => {
    expect(timeOfDay(new Date(2026, 11, 13, 7, 30))).toBe('goodMorning');
    expect(timeOfDay(new Date(2026, 11, 13, 12, 0))).toBe('goodAfternoon');
    expect(timeOfDay(new Date(2026, 11, 13, 16, 0))).toBe('goodEvening');
  });
  it('has the greeting in every language', () => {
    for (const l of ['en', 'hi', 'kn', 'ta', 'te'] as const)
      for (const k of ['greetStudent', 'goodMorning', 'goodAfternoon', 'goodEvening'] as const) expect(MESSAGES[l][k]).toBeTruthy();
  });
});
