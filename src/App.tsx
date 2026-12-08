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
import { ErrorBoundary } from './components/ErrorBoundary';
import { IncomingMedia } from './components/IncomingMedia';
import { Onboarding } from './components/onboarding/Onboarding';
import { Shell } from './components/Shell';
import { useTheme } from './hooks/useTheme';

export default function App() {
  const status = useAuthStore((s) => s.status);
  const hasCredentials = useAuthStore((s) => s.hasCredentials);
  const lockEnabled = useAuthStore((s) => s.lockEnabled);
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
    if (status !== 'unlocked' || !lockEnabled) return;
    preloadPlaybackControls();
    // The library is already in storage from the last session; only re-read it
    // when a scan actually ran, so unlocking does not rebuild every item (and
    // every search/artwork cache) for nothing.
    void autoDiscoverLibrary()
      .then((scanned) => (scanned > 0 ? useLibraryStore.getState().refresh() : undefined))
      .catch(() => undefined);
    // Escalation: three or more failed unlock attempts shorten the idle window to a quarter (min 1 minute).
    const baseMs = appConfig.auth.autoLockMinutes * 60_000;
    const intervalMs = failedUnlockAttempts >= 3 ? Math.max(60_000, baseMs / 4) : baseMs;
    return startAutoLock(
      intervalMs,
      () => useAuthStore.getState().status === 'unlocked',
      () => useAuthStore.getState().logout(),
    );
  }, [status, failedUnlockAttempts, lockEnabled]);

  return (
    <ErrorBoundary>
      {status === 'unlocked' || (hasCredentials && !lockEnabled) ? (
        <>
          <Shell />
          <IncomingMedia />
        </>
      ) : hasCredentials ? (
        <LockScreen />
      ) : (
        <Onboarding />
      )}
    </ErrorBoundary>
  );
}
