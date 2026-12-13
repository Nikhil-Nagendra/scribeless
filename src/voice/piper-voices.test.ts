import { describe, expect, it } from 'vitest';
import { asPiperVoiceId, PIPER_VOICES, piperConfigUrl, piperHint, piperModelUrl, piperVoiceForLang, pickSpeakerId, speakerFeed } from './piper-voices';
import { INDIC_VOICES, migrateSettings, normalizeIndicVoice, usesSarvam } from './instance';
import { normalizeSarvamSpeaker, packChunks, SARVAM_SPEAKERS } from './sarvam';
import { splitText } from './tts-text';

describe('Piper voice table', () => {
  it('has a voice for each Indian language and none for English', () => {
    for (const l of ['hi', 'kn', 'ta', 'te'] as const) expect(piperVoiceForLang(l)?.id).toBe(l);
    expect(piperVoiceForLang('en')).toBeNull();
  });
  it('builds the model and config URLs', () => {
    const v = PIPER_VOICES.hi;
    expect(piperModelUrl(v)).toBe('https://huggingface.co/rhasspy/piper-voices/resolve/main/hi/hi_IN/priyamvada/medium/hi_IN-priyamvada-medium.onnx');
    expect(piperConfigUrl(v)).toBe(piperModelUrl(v) + '.json');
  });
  it('names a female speaker for each model with many speakers', () => {
    expect(PIPER_VOICES.kn.speaker).toMatch(/^knf_/);
    expect(PIPER_VOICES.ta.speaker).toMatch(/^taf_/);
  });
  it('reads a saved voice id', () => {
    expect(asPiperVoiceId('ta')).toBe('ta');
    expect(asPiperVoiceId('toString')).toBeNull();
    expect(asPiperVoiceId(3)).toBeNull();
  });
  it('writes size and licence in the hint, and a non-commercial warning for Hindi', () => {
    expect(piperHint('kn')).toContain('77 MB');
    expect(piperHint('kn')).toContain('CC-BY-SA-4.0');
    expect(piperHint('hi')).toContain('non-commercial');
    expect(piperHint('te')).not.toContain('non-commercial');
  });
});

describe('Piper speaker choice', () => {
  const map = { knm_1: 0, knf_2: 1, knf_3: 2 };
  it('gives null for a model with one speaker', () => {
    expect(pickSpeakerId({}, undefined)).toBeNull();
    expect(pickSpeakerId(undefined, 'knf_2')).toBeNull();
  });
  it('uses the named speaker', () => {
    expect(pickSpeakerId(map, 'knf_3')).toBe(2);
  });
  it('picks the first female speaker when the name is missing', () => {
    expect(pickSpeakerId(map, 'nobody')).toBe(1);
    expect(pickSpeakerId(map)).toBe(1);
  });
  it('gives the "sid" value only to a model that has the input', () => {
    expect(speakerFeed(['input', 'input_lengths', 'scales'], 4)).toBeNull();
    expect(speakerFeed(['input', 'input_lengths', 'scales', 'sid'], 4)).toEqual([4n]);
    expect(speakerFeed(['input', 'sid'], null)).toEqual([0n]);
  });
});

describe('Indian-language voice setting', () => {
  it('knows piper', () => {
    expect(INDIC_VOICES).toContain('piper');
    expect(normalizeIndicVoice('piper')).toBe('piper');
  });
  it('gives auto for a name that this version does not know', () => {
    expect(normalizeIndicVoice('bark')).toBe('auto');
    expect(normalizeIndicVoice(undefined)).toBe('auto');
    expect(migrateSettings({ indicVoice: 'old' as never }).indicVoice).toBe('auto');
    expect(migrateSettings({ indicVoice: 'piper' }).indicVoice).toBe('piper');
    expect(migrateSettings({}).indicVoice).toBe('auto');
  });
});

describe('Hindi sentence split', () => {
  it('ends a part at the danda', () => {
    expect(splitText('मेरा नाम सागर है। आप कैसे हैं।')).toEqual(['मेरा नाम सागर है।', 'आप कैसे हैं।']);
  });
});

describe('Sarvam speaker setting', () => {
  it('keeps a known Bulbul v3 speaker and gives priya for anything else', () => {
    expect(SARVAM_SPEAKERS).toHaveLength(37);
    expect(normalizeSarvamSpeaker('kavya')).toBe('kavya');
    expect(normalizeSarvamSpeaker('Kavya')).toBe('priya');
    expect(normalizeSarvamSpeaker(undefined)).toBe('priya');
    expect(migrateSettings({}).sarvamSpeaker).toBe('priya');
    expect(migrateSettings({ sarvamSpeaker: 'shubh' }).sarvamSpeaker).toBe('shubh');
    expect(migrateSettings({ sarvamSpeaker: 'old' as never }).sarvamSpeaker).toBe('priya');
  });
});

describe('Speech provider setting', () => {
  it('is Scribeless by default, and Sarvam when an old version used Sarvam', () => {
    expect(migrateSettings({}).provider).toBe('scribeless');
    expect(migrateSettings({ provider: 'sarvam' }).provider).toBe('sarvam');
    expect(migrateSettings({ sttEngine: 'sarvam' } as never).provider).toBe('sarvam');
    const old = migrateSettings({ indicVoice: 'sarvam' as never });
    expect(old.provider).toBe('sarvam');
    expect(old.indicVoice).toBe('auto');
    expect('sttEngine' in migrateSettings({ sttEngine: 'local' } as never)).toBe(false);
  });
  it('uses Sarvam only with a key', () => {
    expect(usesSarvam(migrateSettings({ provider: 'sarvam' }))).toBe(false);
    expect(usesSarvam(migrateSettings({ provider: 'sarvam', sarvamKey: 'k' }))).toBe(true);
    expect(usesSarvam(migrateSettings({ provider: 'scribeless', sarvamKey: 'k' }))).toBe(false);
  });
});

describe('Sarvam voice pieces', () => {
  it('joins sentences up to the limit and loses no text', () => {
    expect(packChunks(['One.', 'Two.', 'Three.'], 10)).toEqual(['One. Two.', 'Three.']);
    expect(packChunks(['Short.'], 500)).toEqual(['Short.']);
    expect(packChunks(['', '  '], 500)).toEqual([]);
    const long = 'word '.repeat(300).trim();
    const out = packChunks([long, 'End.'], 500);
    expect(out.every((c) => c.length <= 500)).toBe(true);
    expect(out.join(' ')).toBe(`${long} End.`);
  });
});
