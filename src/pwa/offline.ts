// Offline support: register the service worker (production only) and check what is saved on this device.
// The service worker (scripts/sw-template.js) saves the app. transformers.js saves the models in "transformers-cache".

const BASE = import.meta.env.BASE_URL;

/** Register the service worker and ask the browser not to clear saved models when space is low. */
export function registerServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${BASE}sw.js`, { scope: BASE }).catch((e) => console.warn('Service worker failed', e));
    void navigator.storage?.persist?.().catch(() => false);
  });
  // The page opens from the saved copy, so after a deploy the first open runs the old version.
  // When the new version takes over, reload at once if that loses nothing: the start page is open and nothing is typed.
  // Otherwise tell the app, which offers a reload. Never reload during the exam.
  let had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!had) {
      had = true; // First install: this page is already the newest version.
      return;
    }
    if (safeToReload()) window.location.reload();
    else window.dispatchEvent(new Event(UPDATE_EVENT));
  });
}

/** Fired when a newer version of the app is saved and the page could not reload by itself. */
export const UPDATE_EVENT = 'scribeless-update';

function safeToReload(): boolean {
  const setup = document.querySelector('main.setup');
  if (!setup) return false;
  const typed = [...setup.querySelectorAll<HTMLInputElement>('input:not([type]), input[type="text"]')].some((i) => i.value.trim());
  return !typed;
}

/** True when the app itself is saved: a service worker has finished installing. */
export async function appSaved(): Promise<boolean> {
  if (!('serviceWorker' in navigator)) return false;
  const reg = await navigator.serviceWorker.getRegistration(BASE);
  return !!reg?.active;
}

/**
 * True when the speech-to-text model is fully saved. transformers.js stores a file only after it has
 * downloaded all of it, so both the encoder and the decoder in the cache mean the model can load offline.
 */
export async function modelSaved(model: string): Promise<boolean> {
  if (typeof caches === 'undefined' || !(await caches.has('transformers-cache'))) return false;
  const cache = await caches.open('transformers-cache');
  const urls = (await cache.keys()).map((r) => r.url).filter((u) => u.includes(`/${model}/`));
  return urls.some((u) => /\/encoder_model[^/]*\.onnx$/.test(u)) && urls.some((u) => /\/decoder_model_merged[^/]*\.onnx$/.test(u));
}

/** Ready offline: the app and the speech model for this language are both saved. */
export async function readyOffline(model: string): Promise<boolean> {
  try {
    const [app, stt] = await Promise.all([appSaved(), modelSaved(model)]);
    return app && stt;
  } catch {
    return false;
  }
}
