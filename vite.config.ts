import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

// Content Security Policy. Models load from Hugging Face. All code loads from this site.
export const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self' blob:",
  "connect-src 'self' blob: data: https://huggingface.co https://*.huggingface.co https://*.hf.co https://api.sarvam.ai",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

// Add the policy as a meta tag in production builds. Static hosts (GitHub Pages) cannot set headers.
function cspMeta(): Plugin {
  return {
    name: 'csp-meta',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`);
    },
  };
}

// Service worker for offline use. After the build, list every app-shell file in dist and write dist/sw.js.
// Models (dist/models) and test clips (dist/__test) are left out: transformers.js caches models itself.
function pwa(): Plugin {
  let outDir = 'dist';
  return {
    name: 'scribeless-sw',
    apply: 'build',
    configResolved(c) {
      outDir = c.build.outDir;
    },
    closeBundle() {
      // The admin page is the same app. Static hosts (GitHub Pages) need a file at admin/index.html to serve /admin.
      mkdirSync(join(outDir, 'admin'), { recursive: true });
      copyFileSync(join(outDir, 'index.html'), join(outDir, 'admin', 'index.html'));
      const skip = ['models', '__test', 'sw.js', 'admin'];
      // Left out of the install download, but saved on first use by the service worker:
      // the bundler's spare copy of the ONNX Runtime wasm (the app loads ort/ instead) and the
      // KaTeX .ttf/.woff fonts (every current browser takes .woff2).
      // Piper phonemizer (piper/, about 19 MB): save it on first use only, so users of other voices do not download it.
      const lazy = (rel: string) => /^assets\/ort-wasm/.test(rel) || /\.(ttf|woff)$/.test(rel) || rel.startsWith('piper/');
      const files: string[] = [];
      const walk = (dir: string) => {
        for (const name of readdirSync(dir)) {
          const full = join(dir, name);
          const rel = relative(outDir, full).split(sep).join('/');
          if (skip.some((s) => rel === s || rel.startsWith(`${s}/`))) continue;
          if (statSync(full).isDirectory()) walk(full);
          else if (!lazy(rel)) files.push(rel);
        }
      };
      walk(outDir);
      files.sort();
      const hash = createHash('sha256');
      for (const f of files) hash.update(f).update(readFileSync(join(outDir, f)));
      const template = readFileSync(fileURLToPath(new URL('./scripts/sw-template.js', import.meta.url)), 'utf8');
      const sw = template.replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(files));
      writeFileSync(join(outDir, 'sw.js'), sw);
    },
  };
}

const stub = fileURLToPath(new URL('./src/shims/empty.ts', import.meta.url));

export default defineConfig({
  base: process.env.BASE_PATH || '/',
  plugins: [react(), cspMeta(), pwa()],
  resolve: {
    alias: { 'fs/promises': stub, path: stub },
  },
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@huggingface/transformers', 'kokoro-js'] },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000, sourcemap: false },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
} as never);
