import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { fileURLToPath } from 'node:url';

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

const stub = fileURLToPath(new URL('./src/shims/empty.ts', import.meta.url));

export default defineConfig({
  base: process.env.BASE_PATH || '/',
  plugins: [react(), cspMeta()],
  resolve: {
    alias: { 'fs/promises': stub, path: stub },
  },
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@huggingface/transformers', 'kokoro-js'] },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000, sourcemap: false },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
} as never);
