import { useEffect, useState } from 'react';
import { appConfig } from './config/appConfig';
import { startAutoLock } from './services/auth/autoLock';
import { autoDiscoverLibrary } from './services/deviceLibrary';
import { getPlatform } from './platform/runtime';
import { deviceScanner } from './platform/capacitor/deviceScanner';
import { preloadPlaybackControls } from './store/usePlayerStore';
import { useAuthStore } from './store/useAuthStore';
import { useEqualizerStore } from './store/useEqualizerStore';
import { useLibraryStore } from './store/useLibraryStore';
import { usePrivacyStore } from './store/usePrivacyStore';
import { useStorageVolumesStore } from './store/useStorageVolumesStore';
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
    void useStorageVolumesStore.getState().load().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (getPlatform().kind !== 'capacitor') return;
    // A returning SD card is a real library event: refresh the chips first,
    // then rescan even if the routine auto-scan cooldown has not elapsed.
    return deviceScanner.onStorageVolumesChanged((event) => {
      void useStorageVolumesStore.getState().refresh().catch(() => undefined);
      if (event.event === 'mounted' && useAuthStore.getState().status === 'unlocked') {
        void autoDiscoverLibrary(true)
          .then(() => useLibraryStore.getState().refresh())
          .catch(() => undefined);
      }
    });
  }, []);

  useEffect(() => {
    if (getPlatform().kind !== 'capacitor') return;
    let disposed = false;
    let removeListener: (() => void) | undefined;
    void import('./platform/capacitor/audioOutput')
      .then(({ audioOutput }) => {
        if (disposed) return;
        removeListener = audioOutput.onChanged((profile) => {
          void (async () => {
            const store = useEqualizerStore.getState();
            if (!store.loaded) await store.load();
            await useEqualizerStore.getState().applyDetectedOutput(profile);
          })().catch(() => undefined);
        });
      })
      .catch(() => undefined);
    return () => {
      disposed = true;
      removeListener?.();
    };
  }, []);

  useEffect(() => {
    if (getPlatform().kind !== 'capacitor') return;
    // A file that lands while OG is open should appear without a manual scan.
    // Native collapses the MediaStore burst; this guard stops a long copy job
    // from turning into a full rescan per file.
    let lastLiveScanAt = 0;
    return deviceScanner.onLibraryChanged(() => {
      const now = Date.now();
      if (now - lastLiveScanAt < 1200) return;
      lastLiveScanAt = now;
      void autoDiscoverLibrary(true)
        .then(() => useLibraryStore.getState().refresh())
        .catch(() => undefined);
    });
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
    let disposed = false;
    let removeResume: (() => void) | undefined;
    // New downloads must appear without the user knowing a scan button exists.
    // The scan runs on unlock and again whenever the app comes back to the
    // front, and the store is re-read even when the scan found nothing, so a
    // slow first pass cannot leave the screen showing an older snapshot.
    const discover = () =>
      autoDiscoverLibrary()
        .then(() => useLibraryStore.getState().refresh())
        .catch(() => undefined);
    void discover();
    if (getPlatform().kind === 'capacitor') {
      void import('./platform/capacitor/appEvents')
        .then(({ appEvents }) => appEvents.addListener('appStateChange', (event) => {
          if (event.isActive) void discover();
        }))
        .then((handle) => {
          if (disposed) void handle.remove();
          else removeResume = () => void handle.remove();
        })
        .catch(() => undefined);
    }
    // Escalation: three or more failed unlock attempts shorten the idle window to a quarter (min 1 minute).
    const baseMs = appConfig.auth.autoLockMinutes * 60_000;
    const intervalMs = failedUnlockAttempts >= 3 ? Math.max(60_000, baseMs / 4) : baseMs;
    const stopLock = startAutoLock(
      intervalMs,
      () => useAuthStore.getState().status === 'unlocked',
      () => useAuthStore.getState().logout(),
    );
    return () => {
      disposed = true;
      removeResume?.();
      stopLock();
    };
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
