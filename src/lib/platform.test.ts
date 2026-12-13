import { describe, expect, it } from 'vitest';
import { detectBrowser, detectOs, exampleFolder, flagUrl, recommendedBrowsers } from './platform';

const CHROME_WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const EDGE_WIN = `${CHROME_WIN} Edg/140.0.0.0`;
const SAFARI_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const FIREFOX_LINUX = 'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0';
const CHROME_LINUX = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

describe('platform', () => {
  it('finds the operating system', () => {
    expect(detectOs(CHROME_WIN)).toBe('windows');
    expect(detectOs(SAFARI_MAC)).toBe('mac');
    expect(detectOs(FIREFOX_LINUX)).toBe('linux');
    expect(detectOs('', 'Windows')).toBe('windows');
    expect(detectOs('', 'macOS')).toBe('mac');
  });
  it('finds the browser', () => {
    expect(detectBrowser(CHROME_LINUX, true)).toBe('brave');
    expect(detectBrowser(EDGE_WIN)).toBe('edge');
    expect(detectBrowser(CHROME_WIN)).toBe('chrome');
    expect(detectBrowser(SAFARI_MAC)).toBe('safari');
    expect(detectBrowser(FIREFOX_LINUX)).toBe('firefox');
  });
  it('gives the flag page for Chromium browsers only', () => {
    expect(flagUrl('brave')).toBe('brave://flags/#file-system-access-api');
    expect(flagUrl('edge')).toBe('edge://flags/#file-system-access-api');
    expect(flagUrl('chrome')).toBe('chrome://flags/#file-system-access-api');
    expect(flagUrl('firefox')).toBeNull();
    expect(flagUrl('safari')).toBeNull();
  });
  it('recommends browsers and an example folder per system', () => {
    expect(recommendedBrowsers('windows')[0]).toMatch(/Edge/);
    expect(recommendedBrowsers('linux')[0]).toBe('Chromium');
    expect(exampleFolder('windows')).toBe('D:\\Scribeless\\Exams');
    expect(exampleFolder('mac')).toMatch(/^\/Users\//);
  });
});
