import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import '@fontsource-variable/dm-sans';
import './styles/globals.css';
import { installCrashCapture } from './services/crashCapture';
import { startWindowChrome } from './services/windowChrome';
import { startHardwareBackHandling } from './services/backNavigation';

installCrashCapture();
void startWindowChrome().catch(() => undefined);
startHardwareBackHandling();

const container = document.getElementById('root')!;
const bootStartedAt = performance.now();
let bootSplashDismissed = false;

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

/**
 * The boot mark in index.html covers the empty page while the bundle starts.
 * Keep it up long enough for its entrance to finish, then fade it only after
 * React has painted a frame. A hard 8 s stop keeps a failed render from leaving
 * the cover up forever.
 */
function dismissBootSplash() {
  const splash = document.getElementById('boot-splash');
  if (!splash || bootSplashDismissed) return;
  bootSplashDismissed = true;
  const remaining = Math.max(0, 720 - (performance.now() - bootStartedAt));
  window.setTimeout(() => {
    splash.style.opacity = '0';
    window.setTimeout(() => splash.remove(), 260);
  }, remaining);
}

if (document.getElementById('boot-splash')) {
  const revealWhenPainted = () => {
    window.requestAnimationFrame(() => window.requestAnimationFrame(dismissBootSplash));
  };
  if (container.childElementCount > 0) {
    revealWhenPainted();
  } else {
    const observer = new MutationObserver(() => {
      if (container.childElementCount === 0) return;
      observer.disconnect();
      // A React commit is not a paint: two frames later the real UI is on screen.
      revealWhenPainted();
    });
    observer.observe(container, { childList: true });
  }
  window.setTimeout(dismissBootSplash, 3500);
}
