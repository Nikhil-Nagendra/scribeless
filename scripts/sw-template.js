/* Scribeless service worker. Built by the `pwa` plugin in vite.config.ts; do not edit dist/sw.js.
 *
 * - Precaches the app shell (HTML, JS, CSS, ONNX Runtime wasm, icons) so the app opens with no network.
 * - Does NOT cache model files. transformers.js already stores every model file it downloads
 *   (Hugging Face and this site's models/ folder) in the Cache API ("transformers-cache"), and
 *   kokoro-js stores its voices in "kokoro-voices". The Piper worker stores its voice model in "piper-models".
 *   Caching them here too would double ~300 MB.
 * - The Piper phonemizer files (piper/, about 19 MB) come from this site. They are saved on first use, not at install.
 */
const VERSION = '__VERSION__';
const FILES = __FILES__;
const PREFIX = 'scribeless-shell-';
const CACHE = PREFIX + VERSION;
const BASE = new URL('./', self.location.href).href;
const INDEX = BASE + 'index.html';
const MODELS = BASE + 'models/';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      // "no-cache" revalidates with the server, so a stale index.html from the HTTP cache never lands here.
      .then((cache) => cache.addAll(FILES.map((f) => new Request(BASE + f, { cache: 'no-cache' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = req.url.split('#')[0];
  if (!url.startsWith(BASE) || url.startsWith(MODELS)) return;
  const path = url.split('?')[0];
  // The app page: serve the saved copy at once (fast on bad wifi, works offline).
  // /admin is the same app, so it gets the same page.
  if (req.mode === 'navigate' && (path === BASE || path === INDEX || /^admin\/?(index\.html)?$/.test(path.slice(BASE.length)))) {
    event.respondWith(caches.open(CACHE).then((c) => c.match(INDEX, { ignoreVary: true })).then((r) => r || fetch(req)));
    return;
  }
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(req, { ignoreSearch: true, ignoreVary: true });
      if (hit) return hit;
      const res = await fetch(req);
      // Hashed build files never change, so save any that were not precached (spare fonts, wasm).
      if (res.ok && (path.startsWith(BASE + 'assets/') || path.startsWith(BASE + 'piper/'))) cache.put(req, res.clone()).catch(() => undefined);
      return res;
    }),
  );
});
