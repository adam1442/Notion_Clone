import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from '@/app/App';
import { initGlass } from '@/ui/glass';
import { platform } from '@/platform';
import '@/styles/tokens.css';
import '@/styles/themes.css';
import '@/styles/accents.css';
import '@/styles/base.css';
import '@/styles/typography.css';
import '@/styles/covers.css';
import '@/styles/page-options.css';
import '@/styles/glass.tokens.css';
import '@/styles/motion.generated.css';
import '@/styles/motion.css';
import '@/styles/glass.css';
import '@/styles/print.css';

// Resolve the glass tier before first render so the first frame already has the right material.
initGlass();

const container = document.getElementById('root');
if (!container) throw new Error('Missing #root element');

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Desktop uses its own immutable bundle; only the browser/PWA build registers a service worker.
if (!platform.isDesktop) registerSW({ immediate: true });

// IndexedDB is still the source of truth; request browser-level persistence as an extra safeguard.
if (platform.isDesktop && navigator.storage?.persist) {
  void navigator.storage
    .persist()
    .then((granted) => {
      try {
        localStorage.setItem('daftar.desktop.persist', granted ? 'granted' : 'denied');
      } catch {
        // Settings can still show the platform-independent storage guidance.
      }
    })
    .catch(() => {
      try {
        localStorage.setItem('daftar.desktop.persist', 'denied');
      } catch {
        // Storage diagnostics are best-effort and never block startup.
      }
    });
}
