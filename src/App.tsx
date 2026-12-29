import { useEffect, useRef, useState } from 'react';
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

function isAppAccessible(): boolean {
  const { status, hasCredentials, lockEnabled } = useAuthStore.getState();
  return status === 'unlocked' || (hasCredentials && !lockEnabled);
}

export default function App() {
  const status = useAuthStore((s) => s.status);
  const hasCredentials = useAuthStore((s) => s.hasCredentials);
  const lockEnabled = useAuthStore((s) => s.lockEnabled);
  const failedUnlockAttempts = useAuthStore((s) => s.failedUnlockAttempts);
  const blockScreenshots = usePrivacyStore((s) => s.privacy.blockScreenshots);
  const privateNotifications = usePrivacyStore((s) => s.privacy.privateNotifications);
  const [privacyReady, setPrivacyReady] = useState(false);
  const pendingVolumeScanRef = useRef(false);
  const accessible = status === 'unlocked' || (hasCredentials && !lockEnabled);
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
    const retryTimers: number[] = [];
    const clearRetries = () => {
      while (retryTimers.length > 0) {
        const timer = retryTimers.pop();
        if (timer !== undefined) window.clearTimeout(timer);
      }
    };
    const scanAfterMount = () => {
      clearRetries();
      const runPass = () => {
        void useStorageVolumesStore.getState().refresh().catch(() => undefined);
        void autoDiscoverLibrary(true)
          .then(() => useLibraryStore.getState().refresh())
          .catch(() => undefined);
      };
      // Scan right away, then retry as Android's MediaStore finishes indexing
      // the newly reinserted memory card.
      runPass();
      retryTimers.push(window.setTimeout(runPass, 3000));
      retryTimers.push(window.setTimeout(runPass, 8000));
    };
    // A returning SD card is a real library event: refresh the chips first,
    // then rescan even if the routine auto-scan cooldown has not elapsed.
    const removeListener = deviceScanner.onStorageVolumesChanged((event) => {
      void useStorageVolumesStore.getState().refresh().catch(() => undefined);
      if (event.event === 'mounted') {
        if (isAppAccessible()) scanAfterMount();
        else pendingVolumeScanRef.current = true;
      }
    });
    return () => {
      clearRetries();
      removeListener();
    };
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
      if (!isAppAccessible()) return;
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
    if (!accessible) return;
    preloadPlaybackControls();
    let disposed = false;
    let removeResume: (() => void) | undefined;
    let deferredTimer: number | undefined;
    let followUpTimer: number | undefined;
    // New downloads and reinserted SD cards must appear without the user
    // knowing a scan button exists. Defer briefly on resume so the first
    // visible frame and WelcomeBack dialog paint immediately instead of
    // fighting a heavy bridge scan.
    const discover = (force = false) =>
      autoDiscoverLibrary(force)
        .then(() => useLibraryStore.getState().refresh())
        .catch(() => undefined);
    const scheduleDiscover = (delayMs: number, force = false) => {
      if (deferredTimer !== undefined) window.clearTimeout(deferredTimer);
      deferredTimer = window.setTimeout(() => {
        if (disposed) return;
        void useStorageVolumesStore.getState().refresh().catch(() => undefined);
        void discover(force);
      }, delayMs);
    };
    if (pendingVolumeScanRef.current) {
      pendingVolumeScanRef.current = false;
      scheduleDiscover(400, true);
      followUpTimer = window.setTimeout(() => {
        if (!disposed) void discover(true);
      }, 4500);
    } else {
      scheduleDiscover(600, false);
    }
    if (getPlatform().kind === 'capacitor') {
      void import('./platform/capacitor/appEvents')
        .then(({ appEvents }) => appEvents.addListener('appStateChange', (event) => {
          if (event.isActive) scheduleDiscover(1800, false);
          else if (deferredTimer !== undefined) {
            window.clearTimeout(deferredTimer);
            deferredTimer = undefined;
          }
        }))
        .then((handle) => {
          if (disposed) void handle.remove();
          else removeResume = () => void handle.remove();
        })
        .catch(() => undefined);
    }
    let stopLock: (() => void) | undefined;
    if (lockEnabled) {
      // Escalation: three or more failed unlock attempts shorten the idle window to a quarter (min 1 minute).
      const baseMs = appConfig.auth.autoLockMinutes * 60_000;
      const intervalMs = failedUnlockAttempts >= 3 ? Math.max(60_000, baseMs / 4) : baseMs;
      stopLock = startAutoLock(
        intervalMs,
        () => useAuthStore.getState().status === 'unlocked',
        () => useAuthStore.getState().logout(),
      );
    }
    return () => {
      disposed = true;
      if (deferredTimer !== undefined) window.clearTimeout(deferredTimer);
      if (followUpTimer !== undefined) window.clearTimeout(followUpTimer);
      removeResume?.();
      stopLock?.();
    };
  }, [accessible, failedUnlockAttempts, lockEnabled]);

  return (
    <ErrorBoundary>
      {accessible ? (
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
