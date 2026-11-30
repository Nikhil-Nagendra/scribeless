import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'katex/dist/katex.min.css';
import './index.css';
import App from './App.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Test hook for development only. It is not in production builds.
if (import.meta.env.DEV) {
  void Promise.all([import('./voice/instance'), import('./lib/math')]).then(([voice, math]) => {
    (window as unknown as Record<string, unknown>).__scribeless = { ...voice, ...math };
  });
}
