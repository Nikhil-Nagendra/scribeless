import { describe, expect, it } from 'vitest';
import { deviceAdvice, detectBrowser, detectOs, type DeviceReport } from './device';

const WIN_CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const WIN_EDGE = `${WIN_CHROME} Edg/126.0.0.0`;
const MAC_CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const MAC_SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';
const LINUX_CHROMIUM = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Ubuntu Chromium/126.0.0.0 Chrome/126.0.0.0 Safari/537.36';
const CHROMEOS = 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const FIREFOX = 'Mozilla/5.0 (X11; Linux x86_64; rv:127.0) Gecko/20100101 Firefox/127.0';

describe('detectOs', () => {
  it('reads user agents', () => {
    expect(detectOs(WIN_CHROME)).toBe('windows');
    expect(detectOs(WIN_EDGE)).toBe('windows');
    expect(detectOs(MAC_CHROME)).toBe('macos');
    expect(detectOs(MAC_SAFARI)).toBe('macos');
    expect(detectOs(LINUX_CHROMIUM)).toBe('linux');
    expect(detectOs(CHROMEOS)).toBe('chromeos');
    expect(detectOs(FIREFOX)).toBe('linux');
    expect(detectOs('curl/8')).toBe('other');
  });
  it('uses the platform hint', () => {
    expect(detectOs('', 'Windows')).toBe('windows');
    expect(detectOs('', 'macOS')).toBe('macos');
    expect(detectOs('', 'Chrome OS')).toBe('chromeos');
  });
});

describe('detectBrowser', () => {
  it('reads user agents', () => {
    expect(detectBrowser(WIN_CHROME, false)).toBe('chrome');
    expect(detectBrowser(WIN_EDGE, false)).toBe('edge');
    expect(detectBrowser(MAC_CHROME, false)).toBe('chrome');
    expect(detectBrowser(MAC_SAFARI, false)).toBe('safari');
    expect(detectBrowser(LINUX_CHROMIUM, false)).toBe('chromium');
    expect(detectBrowser(CHROMEOS, false)).toBe('chrome');
    expect(detectBrowser(FIREFOX, false)).toBe('firefox');
    expect(detectBrowser('curl/8', false)).toBe('other');
  });
  it('Brave hides in the Chrome user agent', () => {
    expect(detectBrowser(WIN_CHROME, true)).toBe('brave');
  });
});

const good: DeviceReport = { os: 'linux', browser: 'chrome', gpu: 'ok', systemVoices: 3, canPickFolder: true, crossOriginIsolated: true };
const find = (r: DeviceReport, id: string) => deviceAdvice(r).find((a) => a.id === id)!;

describe('deviceAdvice', () => {
  it('says ok when all is fine', () => {
    const a = deviceAdvice(good);
    expect(a.length).toBeGreaterThanOrEqual(3);
    expect(a.every((x) => x.level === 'ok')).toBe(true);
  });
  it('warns about the GPU on Linux with the flags', () => {
    for (const gpu of ['no-api', 'no-adapter'] as const) {
      const a = find({ ...good, gpu }, 'gpu');
      expect(a.level).toBe('warn');
      expect(a.fix).toContain('Vulkan');
      expect(a.fix).toContain('chromium-flags.conf');
      expect(a.command).toBe('--enable-unsafe-webgpu --enable-features=Vulkan');
    }
  });
  it('gives a note, not a warning, for a missing GPU on Windows and macOS', () => {
    expect(find({ ...good, os: 'windows', gpu: 'no-adapter' }, 'gpu').level).toBe('info');
    const mac = find({ ...good, os: 'macos', gpu: 'no-adapter' }, 'gpu');
    expect(mac.level).toBe('info');
    expect(mac.fix).toContain('chrome://gpu');
  });
  it('explains missing voices per system', () => {
    const lin = find({ ...good, systemVoices: 0 }, 'voices');
    expect(lin.level).toBe('warn');
    expect(lin.command).toContain('sudo apt install speech-dispatcher espeak-ng');
    expect(lin.command).toContain('sudo pacman -S speech-dispatcher espeak-ng');
    expect(lin.command).toContain('sudo dnf install speech-dispatcher espeak-ng');
    expect(find({ ...good, os: 'windows', systemVoices: 0 }, 'voices').fix).toContain('Time & language > Speech');
    expect(find({ ...good, os: 'macos', systemVoices: 0 }, 'voices').fix).toContain('Spoken Content');
  });
  it('tells Brave how to turn on folders', () => {
    const a = find({ ...good, browser: 'brave', canPickFolder: false }, 'folder');
    expect(a.level).toBe('warn');
    expect(a.fix).toContain('brave://flags/#file-system-access-api');
  });
  it('recommends Chrome or Edge to Firefox and Safari users', () => {
    for (const browser of ['firefox', 'safari'] as const) {
      const r = { ...good, browser, canPickFolder: false };
      expect(find(r, 'browser').level).toBe('warn');
      expect(find(r, 'folder').fix).toContain('Chrome or Edge');
    }
  });
});
