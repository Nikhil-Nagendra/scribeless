import { describe, expect, it } from 'vitest';
import { defaultSettings, loadSettings, saveSettings } from './instance';

const store = () => {
  const m = new Map<string, string>();
  return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

describe('Sarvam API key storage', () => {
  it('never writes the key to localStorage', () => {
    const local = store();
    const session = store();
    saveSettings({ ...defaultSettings(), sarvamKey: 'sk-secret' }, local, session);
    expect([...local.m.values()].join()).not.toContain('sk-secret');
    expect([...session.m.values()]).toContain('sk-secret');
  });

  it('reads the key back from sessionStorage', () => {
    const local = store();
    const session = store();
    saveSettings({ ...defaultSettings(), sarvamKey: 'sk-secret', rate: 1.2 }, local, session);
    const s = loadSettings(local, session);
    expect(s.sarvamKey).toBe('sk-secret');
    expect(s.rate).toBe(1.2);
  });

  it('forgets the key when the tab closes (new sessionStorage)', () => {
    const local = store();
    saveSettings({ ...defaultSettings(), sarvamKey: 'sk-secret' }, local, store());
    expect(loadSettings(local, store()).sarvamKey).toBe('');
  });

  it('moves a key that an older version saved in localStorage, then removes the old copy', () => {
    const local = store();
    const session = store();
    local.setItem('scribeless.settings.v2', JSON.stringify({ sarvamKey: 'sk-old', pauseMs: 3000 }));
    const s = loadSettings(local, session);
    expect(s.sarvamKey).toBe('sk-old');
    expect(s.pauseMs).toBe(3000);
    saveSettings(s, local, session);
    expect(local.m.get('scribeless.settings.v2')).not.toContain('sk-old');
  });

  it('removes the key from sessionStorage when the helper clears it', () => {
    const local = store();
    const session = store();
    saveSettings({ ...defaultSettings(), sarvamKey: 'sk' }, local, session);
    saveSettings({ ...defaultSettings(), sarvamKey: '' }, local, session);
    expect(session.m.size).toBe(0);
  });

  it('uses defaults when stored settings are not valid JSON', () => {
    const local = store();
    local.setItem('scribeless.settings.v2', '{broken');
    expect(loadSettings(local, store()).pauseMs).toBe(defaultSettings().pauseMs);
  });
});
