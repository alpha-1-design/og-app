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

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

/**
 * The boot mark in index.html covers the empty page while the bundle starts.
 * Drop it as soon as React has painted something, and never leave it up if the
 * app cannot render: the error boundary sits under it.
 */
function dismissBootSplash() {
  const splash = document.getElementById('boot-splash');
  if (!splash) return;
  splash.style.opacity = '0';
  window.setTimeout(() => splash.remove(), 260);
}

if (document.getElementById('boot-splash')) {
  const observer = new MutationObserver(() => {
    if (container.childElementCount === 0) return;
    observer.disconnect();
    dismissBootSplash();
  });
  observer.observe(container, { childList: true });
  window.setTimeout(dismissBootSplash, 8000);
}
