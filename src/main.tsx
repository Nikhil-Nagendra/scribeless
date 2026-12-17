import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'katex/dist/katex.min.css';
import './index.css';
import App from './App.tsx';
import { registerServiceWorker } from './pwa/offline';
import { probeGpu } from './lib/device';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

registerServiceWorker();
// Check early for a real graphics adapter. hasWebGpu() uses the result.
void probeGpu();

// Test hook for development only. It is not in production builds.
if (import.meta.env.DEV) {
  void Promise.all([import('./voice/instance'), import('./lib/math')]).then(([voice, math]) => {
    // Fake microphone: feed a recorded clip into the voice detector, as if the student spoke it.
    const rec = voice.recorder as unknown as { ctx: AudioContext | null; init: () => Promise<void>; frameHook: ((b: Float32Array) => void) | null };
    const fake = {
      on() {
        rec.init = async () => {
          if (!rec.ctx) rec.ctx = new AudioContext({ sampleRate: 16000 });
        };
      },
      async feed(url: string) {
        const ac = new AudioContext({ sampleRate: 16000 });
        const data = (await ac.decodeAudioData(await (await fetch(url)).arrayBuffer())).getChannelData(0);
        for (let i = 0; i < 600 && !rec.frameHook; i++) await new Promise((r) => setTimeout(r, 100));
        if (!rec.frameHook) return 'not listening';
        const noise = () => Float32Array.from({ length: 1024 }, () => (Math.random() - 0.5) * 0.002);
        for (let i = 0; i < 20; i++) rec.frameHook?.(noise());
        for (let i = 0; i + 1024 <= data.length; i += 1024) rec.frameHook?.(data.slice(i, i + 1024));
        for (let i = 0; i < 250 && rec.frameHook; i++) rec.frameHook(noise());
        return 'fed';
      },
    };
    (window as unknown as Record<string, unknown>).__scribeless = { ...voice, ...math, fake };
  });
}
