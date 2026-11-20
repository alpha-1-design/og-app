import { readJson, writeJson } from './auth/storage';

const STORAGE_KEY = 'og.crash.log';
const MAX_ENTRIES = 12;
const MAX_MESSAGE = 300;
const MAX_STACK = 1200;

export type CrashKind = 'window' | 'promise' | 'react';

export interface CrashEntry {
  at: number;
  kind: CrashKind;
  message: string;
  stack?: string;
}

export function readCrashes(): CrashEntry[] {
  return readJson<CrashEntry[]>(STORAGE_KEY) ?? [];
}

export function clearCrashes(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage unavailable: nothing to clear.
  }
}

/** Trims and persists one crash. Never throws: reporting must not be able to crash. */
export function recordCrash(entry: Omit<CrashEntry, 'at'>): void {
  const next: CrashEntry[] = [
    ...readCrashes(),
    {
      at: Date.now(),
      kind: entry.kind,
      message: (entry.message ?? 'Unknown error').slice(0, MAX_MESSAGE),
      ...(entry.stack ? { stack: entry.stack.slice(0, MAX_STACK) } : {}),
    },
  ].slice(-MAX_ENTRIES);
  try {
    writeJson(STORAGE_KEY, next);
  } catch {
    // Storage unavailable: the crash is lost, which is acceptable.
  }
}

let installed = false;

/**
 * Catches stray errors so a tester can email them later. Silent and local: the
 * log stays on the device until the user sends a report themselves.
 */
export function installCrashCapture(): () => void {
  if (installed) return () => undefined;
  installed = true;

  const onError = (event: ErrorEvent) => {
    const error = event.error;
    if (error instanceof Error) {
      recordCrash({ kind: 'window', message: error.message || event.message, stack: error.stack });
    } else {
      recordCrash({ kind: 'window', message: event.message || 'Unknown window error' });
    }
  };
  const onRejection = (event: PromiseRejectionEvent) => {
    const reason = event.reason;
    if (reason instanceof Error) {
      recordCrash({ kind: 'promise', message: reason.message || 'Unhandled promise rejection', stack: reason.stack });
    } else {
      recordCrash({ kind: 'promise', message: String(reason ?? 'Unhandled promise rejection') });
    }
  };

  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);
  return () => {
    window.removeEventListener('error', onError);
    window.removeEventListener('unhandledrejection', onRejection);
    installed = false;
  };
}
