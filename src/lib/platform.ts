// Which computer and browser the admin uses, to say how to turn on saving to a folder.
// Pure; tested. The page passes in navigator values.

export type Os = 'windows' | 'mac' | 'linux' | 'other';
export type Browser = 'brave' | 'edge' | 'chrome' | 'chromium' | 'opera' | 'vivaldi' | 'firefox' | 'safari' | 'other';

export function detectOs(ua: string, platform = ''): Os {
  const s = `${platform} ${ua}`.toLowerCase();
  if (s.includes('win')) return 'windows';
  if (s.includes('mac') || s.includes('iphone') || s.includes('ipad')) return 'mac';
  if (s.includes('linux') || s.includes('x11') || s.includes('cros')) return 'linux';
  return 'other';
}

export function detectBrowser(ua: string, isBrave = false): Browser {
  if (isBrave) return 'brave';
  if (/Edg\//.test(ua)) return 'edge';
  if (/OPR\//.test(ua)) return 'opera';
  if (/Vivaldi/.test(ua)) return 'vivaldi';
  if (/Firefox\//.test(ua)) return 'firefox';
  if (/Chromium\//.test(ua)) return 'chromium';
  if (/Chrome\//.test(ua)) return 'chrome';
  if (/Safari\//.test(ua)) return 'safari';
  return 'other';
}

export const OS_NAME: Record<Os, string> = { windows: 'Windows', mac: 'macOS', linux: 'Linux', other: 'this computer' };
export const BROWSER_NAME: Record<Browser, string> = {
  brave: 'Brave', edge: 'Microsoft Edge', chrome: 'Google Chrome', chromium: 'Chromium', opera: 'Opera', vivaldi: 'Vivaldi',
  firefox: 'Firefox', safari: 'Safari', other: 'this browser',
};

/** The settings page of the flag that turns on saving to a folder, or null when the browser has none. */
export function flagUrl(b: Browser): string | null {
  switch (b) {
    case 'brave': return 'brave://flags/#file-system-access-api';
    case 'edge': return 'edge://flags/#file-system-access-api';
    case 'opera': return 'opera://flags/#file-system-access-api';
    case 'vivaldi': return 'vivaldi://flags/#file-system-access-api';
    case 'chrome':
    case 'chromium': return 'chrome://flags/#file-system-access-api';
    default: return null;
  }
}

/** Chromium browsers to recommend on this system, best first. */
export function recommendedBrowsers(os: Os): string[] {
  if (os === 'windows') return ['Microsoft Edge (already installed)', 'Google Chrome'];
  if (os === 'mac') return ['Google Chrome', 'Microsoft Edge'];
  if (os === 'linux') return ['Chromium', 'Google Chrome'];
  return ['Google Chrome', 'Microsoft Edge'];
}

/** An example folder path on this system. */
export function exampleFolder(os: Os): string {
  if (os === 'windows') return 'D:\\Scribeless\\Exams';
  if (os === 'mac') return '/Users/you/Documents/Scribeless/Exams';
  if (os === 'linux') return '/home/you/Documents/Scribeless/Exams';
  return 'Documents/Scribeless/Exams';
}

export interface SystemInfo {
  os: Os;
  browser: Browser;
}

export function systemInfo(): SystemInfo {
  const n = navigator as Navigator & { brave?: unknown; userAgentData?: { platform?: string } };
  return { os: detectOs(n.userAgent, n.userAgentData?.platform ?? n.platform), browser: detectBrowser(n.userAgent, !!n.brave) };
}
