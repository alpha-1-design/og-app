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

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
