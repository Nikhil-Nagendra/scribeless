// Tells the student whether Scribeless works without internet on this device.
// The text sits in a polite live region, so a screen reader announces the change to "Ready offline".
import { useEffect, useState } from 'react';
import { readyOffline } from '../pwa/offline';
import { langInfo, type Lang } from '../lib/i18n';

interface Props {
  lang: Lang;
  /** Speech-to-text model for this language. */
  model: string;
}

export function OfflineStatus({ lang, model }: Props) {
  const [ready, setReady] = useState<boolean | null>(null);
  const [online, setOnline] = useState(() => navigator.onLine);

  useEffect(() => {
    let stop = false;
    let timer = 0;
    setReady(null);
    const check = async () => {
      const ok = await readyOffline(model);
      if (stop) return;
      setReady(ok);
      // The model may still be downloading. Look again until it is saved.
      if (!ok) timer = window.setTimeout(check, 3000);
    };
    void check();
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
  }, [model]);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  if (!import.meta.env.PROD) return null;
  const name = langInfo(lang).name;
  let text = '';
  if (ready) text = `Ready offline. Scribeless and the ${name} speech model are saved on this device, so the exam works without internet.`;
  else if (ready === false && !online) text = `You are offline. The ${name} speech model is not saved yet. Connect to the internet once to download it.`;
  else if (ready === false) text = `Saving for offline use. The ${name} speech model is downloading; after that, Scribeless works without internet.`;

  return (
    <p className={`offline${ready ? ' ready' : ''}`} role="status" aria-live="polite" aria-atomic="true">
      {text && <span className="offline-dot" aria-hidden="true" />}
      {text}
    </p>
  );
}
