import { create } from 'zustand';
import type { DatabaseApi } from '../platform';
import { getPlatform } from '../platform/runtime';

const LOOKUP_STORE = 'app-settings';
const LOOKUP_ID = 'online-lookup';
/** Mirrored so a lookup can be refused synchronously before any network call. */
const LOOKUP_MIRROR_KEY = 'og.onlineLookup';

interface LookupState {
  onlineLookup: boolean;
  loaded: boolean;
  saving: boolean;
  error: string | null;
  load: () => Promise<void>;
  setOnlineLookup: (enabled: boolean) => Promise<void>;
}

function readMirror(): boolean {
  try {
    // Privacy by default: a lookup never leaves the device until it is enabled.
    return localStorage.getItem(LOOKUP_MIRROR_KEY) === 'on';
  } catch {
    return false;
  }
}

function writeMirror(enabled: boolean): void {
  try {
    localStorage.setItem(LOOKUP_MIRROR_KEY, enabled ? 'on' : 'off');
  } catch {
    // Storage blocked: the database stays the source of truth.
  }
}

/** Synchronous answer for services outside React. Defaults to off. */
export function onlineLookupEnabled(): boolean {
  return readMirror();
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function createLookupStore(database: DatabaseApi) {
  return create<LookupState>()((set) => ({
    onlineLookup: readMirror(),
    loaded: false,
    saving: false,
    error: null,
    load: async () => {
      try {
        const stored = await database.get<unknown>(LOOKUP_STORE, LOOKUP_ID);
        if (stored === undefined) {
          writeMirror(false);
          set({ onlineLookup: false, loaded: true, error: null });
          return;
        }
        const enabled = Boolean(stored && typeof stored === 'object' && (stored as { onlineLookup?: unknown }).onlineLookup === true);
        writeMirror(enabled);
        set({ onlineLookup: enabled, loaded: true, error: null });
      } catch (error) {
        set({ loaded: true, error: errorMessage(error) });
      }
    },
    setOnlineLookup: async (enabled) => {
      set({ saving: true, error: null });
      try {
        await database.put(LOOKUP_STORE, { id: LOOKUP_ID, onlineLookup: enabled });
        writeMirror(enabled);
        set({ onlineLookup: enabled, saving: false, error: null });
      } catch (error) {
        set({ saving: false, error: errorMessage(error) });
        throw error;
      }
    },
  }));
}

export const useLookupStore = createLookupStore(getPlatform().database);
