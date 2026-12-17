// Which computer and browser is this, and what is missing on it? The admin page shows the answer and the exact fix.
import { canPickFolder } from '../store/exam-folder';

export type Os = 'windows' | 'macos' | 'linux' | 'chromeos' | 'android' | 'ios' | 'other';
export type BrowserName = 'chrome' | 'edge' | 'brave' | 'chromium' | 'firefox' | 'safari' | 'other';
export type GpuStatus = 'ok' | 'no-adapter' | 'no-api';

export interface DeviceReport {
  os: Os;
  browser: BrowserName;
  gpu: GpuStatus;
  systemVoices: number;
  canPickFolder: boolean;
  crossOriginIsolated: boolean;
}

export interface Advice {
  id: string;
  level: 'ok' | 'warn' | 'info';
  title: string;
  fix?: string;
  command?: string;
}

export const OS_NAMES: Record<Os, string> = {
  windows: 'Windows',
  macos: 'macOS',
  linux: 'Linux',
  chromeos: 'ChromeOS',
  android: 'Android',
  ios: 'iOS',
  other: 'Unknown system',
};
export const BROWSER_NAMES: Record<BrowserName, string> = {
  chrome: 'Chrome',
  edge: 'Edge',
  brave: 'Brave',
  chromium: 'Chromium',
  firefox: 'Firefox',
  safari: 'Safari',
  other: 'Unknown browser',
};

export function detectOs(ua: string, uaDataPlatform?: string): Os {
  const p = (uaDataPlatform ?? '').toLowerCase();
  if (/\bCrOS\b/.test(ua) || p === 'chrome os' || p === 'chromeos') return 'chromeos';
  if (/Android/i.test(ua) || p === 'android') return 'android';
  if (/iPhone|iPad|iPod/.test(ua) || p === 'ios') return 'ios';
  if (/Windows/i.test(ua) || p === 'windows') return 'windows';
  if (/Macintosh|Mac OS X/.test(ua) || p === 'macos') return 'macos';
  if (/Linux|X11/.test(ua) || p === 'linux') return 'linux';
  return 'other';
}

export function detectBrowser(ua: string, isBrave: boolean): BrowserName {
  if (isBrave) return 'brave';
  if (/Firefox\/|FxiOS\//.test(ua)) return 'firefox';
  if (/Edg\/|EdgA\/|EdgiOS\/|Edge\//.test(ua)) return 'edge';
  if (/Chrome\/|CriOS\//.test(ua)) return /Chromium\//.test(ua) ? 'chromium' : 'chrome';
  if (/Chromium\//.test(ua)) return 'chromium';
  if (/Safari\//.test(ua)) return 'safari';
  return 'other';
}

const isChromeFamily = (b: BrowserName) => b === 'chrome' || b === 'chromium' || b === 'brave';

export function deviceAdvice(r: DeviceReport): Advice[] {
  const out: Advice[] = [];
  const os = OS_NAMES[r.os];
  const browser = BROWSER_NAMES[r.browser];

  if (r.browser === 'firefox' || r.browser === 'safari') {
    out.push({
      id: 'browser',
      level: 'warn',
      title: `${browser} is not the best choice`,
      fix: 'Use Chrome or Edge. They have WebGPU (fast models) and can save the exam to a folder.',
    });
  } else {
    out.push({ id: 'browser', level: 'ok', title: `${browser} on ${os} works well` });
  }

  if (r.gpu === 'ok') {
    out.push({ id: 'gpu', level: 'ok', title: 'Graphics card (WebGPU) is ready' });
  } else if (r.os === 'linux' && isChromeFamily(r.browser)) {
    out.push({
      id: 'gpu',
      level: 'warn',
      title: 'No graphics card found. The models run on the processor, which is slower.',
      fix:
        'Install the Vulkan driver for your graphics card. Then start the browser with these flags: ' +
        '--enable-unsafe-webgpu --enable-features=Vulkan. ' +
        'Put them in ~/.config/chromium-flags.conf or ~/.config/chrome-flags.conf, one line, and restart the browser.',
      command: '--enable-unsafe-webgpu --enable-features=Vulkan',
    });
  } else if (r.os === 'windows' || r.os === 'macos') {
    out.push({
      id: 'gpu',
      level: 'info',
      title: 'No graphics card found. The models run on the processor, which is slower.',
      fix: 'Update the browser and the graphics driver. Open chrome://gpu and check that WebGPU says "Hardware accelerated".',
    });
  } else {
    out.push({
      id: 'gpu',
      level: 'info',
      title: 'No graphics card found. The models run on the processor, which is slower.',
      fix: 'Update the browser. Chrome or Edge on a computer with a graphics card is fastest.',
    });
  }

  if (r.systemVoices > 0) {
    out.push({ id: 'voices', level: 'ok', title: `${r.systemVoices} system voice${r.systemVoices === 1 ? '' : 's'} found` });
  } else if (r.os === 'linux') {
    out.push({
      id: 'voices',
      level: 'warn',
      title: 'No system voice found. The backup voice is silent.',
      fix: 'Install a speech service, then restart the browser. Pick the line for your system: Debian, Ubuntu: apt. Arch: pacman. Fedora: dnf.',
      command: [
        'Debian, Ubuntu: sudo apt install speech-dispatcher espeak-ng',
        'Arch: sudo pacman -S speech-dispatcher espeak-ng',
        'Fedora: sudo dnf install speech-dispatcher espeak-ng',
      ].join('\n'),
    });
  } else if (r.os === 'windows') {
    out.push({
      id: 'voices',
      level: 'warn',
      title: 'No system voice found. The backup voice is silent.',
      fix: 'Open Settings > Time & language > Speech. Add a voice. Then restart the browser.',
    });
  } else if (r.os === 'macos') {
    out.push({
      id: 'voices',
      level: 'warn',
      title: 'No system voice found. The backup voice is silent.',
      fix: 'Open System Settings > Accessibility > Spoken Content. Choose a System voice. Then restart the browser.',
    });
  } else {
    out.push({
      id: 'voices',
      level: 'warn',
      title: 'No system voice found. The backup voice is silent.',
      fix: 'Add a text-to-speech voice in the system settings. Then restart the browser.',
    });
  }

  if (r.canPickFolder) {
    out.push({ id: 'folder', level: 'ok', title: 'Saving to a folder works' });
  } else if (r.browser === 'brave') {
    out.push({
      id: 'folder',
      level: 'warn',
      title: 'Saving to a folder is off in Brave.',
      fix: 'Open brave://flags/#file-system-access-api. Set it to Enabled. Then relaunch Brave.',
      command: 'brave://flags/#file-system-access-api',
    });
  } else if (r.browser === 'firefox' || r.browser === 'safari') {
    out.push({
      id: 'folder',
      level: 'warn',
      title: `${browser} cannot save to a folder.`,
      fix: 'Use Chrome or Edge. Until then, the exam is saved as a zip file download.',
    });
  } else {
    out.push({
      id: 'folder',
      level: 'info',
      title: 'Saving to a folder is not available. The exam is saved as a zip file download.',
      fix: 'Update the browser, or use Chrome or Edge.',
    });
  }

  return out;
}

let gpuCache: { status: GpuStatus; f16: boolean } | null = null;
let gpuPending: Promise<{ status: GpuStatus; f16: boolean }> | null = null;

/** Ask the browser for a real graphics adapter. Having navigator.gpu is not enough: the driver can still be missing. */
export function probeGpu(): Promise<{ status: GpuStatus; f16: boolean }> {
  if (gpuCache) return Promise.resolve(gpuCache);
  gpuPending ??= (async () => {
    let r: { status: GpuStatus; f16: boolean } = { status: 'no-api', f16: false };
    const gpu = typeof navigator === 'undefined' ? undefined : (navigator as Navigator & { gpu?: { requestAdapter(): Promise<{ features: Set<string> } | null> } }).gpu;
    if (gpu) {
      try {
        const adapter = await gpu.requestAdapter();
        r = adapter ? { status: 'ok', f16: adapter.features.has('shader-f16') } : { status: 'no-adapter', f16: false };
      } catch {
        r = { status: 'no-adapter', f16: false };
      }
    }
    gpuCache = r;
    return r;
  })();
  return gpuPending;
}

/** The result of probeGpu() once it has finished. null before that. */
export function gpuProbeResult(): { status: GpuStatus; f16: boolean } | null {
  return gpuCache;
}

/** How many voices the system speech service offers. Waits a little if the list is still empty. */
export async function countSystemVoices(timeoutMs = 1500): Promise<number> {
  if (typeof speechSynthesis === 'undefined') return 0;
  const n = speechSynthesis.getVoices().length;
  if (n > 0) return n;
  return new Promise<number>((resolve) => {
    const done = () => {
      clearTimeout(t);
      speechSynthesis.removeEventListener('voiceschanged', done);
      resolve(speechSynthesis.getVoices().length);
    };
    const t = setTimeout(done, timeoutMs);
    speechSynthesis.addEventListener('voiceschanged', done);
  });
}

export async function deviceReport(): Promise<DeviceReport> {
  const nav = navigator as Navigator & { brave?: { isBrave?: () => Promise<boolean> }; userAgentData?: { platform?: string } };
  let isBrave = false;
  try {
    isBrave = (await nav.brave?.isBrave?.()) === true;
  } catch {
    isBrave = false;
  }
  const [gpu, systemVoices] = await Promise.all([probeGpu(), countSystemVoices()]);
  return {
    os: detectOs(navigator.userAgent, nav.userAgentData?.platform),
    browser: detectBrowser(navigator.userAgent, isBrave),
    gpu: gpu.status,
    systemVoices,
    canPickFolder: canPickFolder(),
    crossOriginIsolated: self.crossOriginIsolated === true,
  };
}
