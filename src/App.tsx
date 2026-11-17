import { useEffect, useState } from 'react';
import { appConfig } from './config/appConfig';
import { startAutoLock } from './services/auth/autoLock';
import { autoDiscoverLibrary } from './services/deviceLibrary';
import { getPlatform } from './platform/runtime';
import { preloadPlaybackControls } from './store/usePlayerStore';
import { useAuthStore } from './store/useAuthStore';
import { useLibraryStore } from './store/useLibraryStore';
import { usePrivacyStore } from './store/usePrivacyStore';
import { LockScreen } from './components/LockScreen';
import { markLaunched } from './services/welcomeBackState';
import { Onboarding } from './components/onboarding/Onboarding';
import { Shell } from './components/Shell';
import { useTheme } from './hooks/useTheme';

export default function App() {
  const status = useAuthStore((s) => s.status);
  const hasCredentials = useAuthStore((s) => s.hasCredentials);
  const failedUnlockAttempts = useAuthStore((s) => s.failedUnlockAttempts);
  const blockScreenshots = usePrivacyStore((s) => s.privacy.blockScreenshots);
  const privateNotifications = usePrivacyStore((s) => s.privacy.privateNotifications);
  const [privacyReady, setPrivacyReady] = useState(false);
  useTheme();

  useEffect(() => {
    void usePrivacyStore
      .getState()
      .load()
      .catch(() => undefined)
      .finally(() => setPrivacyReady(true));
  }, []);

  useEffect(() => {
    if (!privacyReady) return;
    void getPlatform().privacy.setSecure(blockScreenshots).catch(() => undefined);
  }, [blockScreenshots, privacyReady]);

  useEffect(() => {
    if (!privacyReady) return;
    void getPlatform().notifications.setLockScreenPrivate?.(privateNotifications).catch(() => undefined);
  }, [privateNotifications, privacyReady]);

  useEffect(() => {
    // The first successful onboarding/unlock marks this device as launched.
    // The welcome-back greeting is gated on this flag, so the very first run
    // (before any unlock) never shows it.
    if (status === 'unlocked') markLaunched();
  }, [status]);

  useEffect(() => {
    if (status !== 'unlocked') return;
    preloadPlaybackControls();
    void autoDiscoverLibrary()
      .then(() => useLibraryStore.getState().refresh())
      .catch(() => undefined);
    // Escalation: three or more failed unlock attempts shorten the idle window to a quarter (min 1 minute).
    const baseMs = appConfig.auth.autoLockMinutes * 60_000;
    const intervalMs = failedUnlockAttempts >= 3 ? Math.max(60_000, baseMs / 4) : baseMs;
    return startAutoLock(
      intervalMs,
      () => useAuthStore.getState().status === 'unlocked',
      () => useAuthStore.getState().logout(),
    );
  }, [status, failedUnlockAttempts]);

  if (status === 'unlocked') return <Shell />;
  return hasCredentials ? <LockScreen /> : <Onboarding />;
}
