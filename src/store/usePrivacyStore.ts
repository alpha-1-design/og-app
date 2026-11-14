import { create } from 'zustand';
import type { DatabaseApi } from '../platform';
import { getPlatform } from '../platform/runtime';

const PRIVACY_STORE = 'app-settings';
const PRIVACY_ID = 'local-privacy';

export interface LocalPrivacy {
  id: string;
  blockScreenshots: boolean;
  privateNotifications: boolean;
}

const DEFAULT_PRIVACY: LocalPrivacy = { id: PRIVACY_ID, blockScreenshots: false, privateNotifications: true };

interface PrivacyState {
  privacy: LocalPrivacy;
  loading: boolean;
  saving: boolean;
  error: string | null;
  load: () => Promise<void>;
  setBlockScreenshots: (enabled: boolean) => Promise<void>;
  setPrivateNotifications: (enabled: boolean) => Promise<void>;
}

function isLocalPrivacy(value: unknown): value is LocalPrivacy {
  if (!value || typeof value !== 'object') return false;
  const privacy = value as Record<string, unknown>;
  return (
    privacy.id === PRIVACY_ID &&
    typeof privacy.blockScreenshots === 'boolean' &&
    typeof privacy.privateNotifications === 'boolean'
  );
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function createPrivacyStore(database: DatabaseApi) {
  return create<PrivacyState>()((set, get) => ({
    privacy: DEFAULT_PRIVACY,
    loading: false,
    saving: false,
    error: null,
    load: async () => {
      set({ loading: true, error: null });
      try {
        const stored = await database.get<unknown>(PRIVACY_STORE, PRIVACY_ID);
        if (stored !== undefined && !isLocalPrivacy(stored)) {
          throw new TypeError('Saved privacy settings are invalid.');
        }
        set({ privacy: stored === undefined ? DEFAULT_PRIVACY : stored, error: null });
      } catch (error) {
        set({ error: errorMessage(error) });
        throw error;
      } finally {
        set({ loading: false });
      }
    },
    setBlockScreenshots: async (enabled) => {
      const privacy: LocalPrivacy = { ...get().privacy, blockScreenshots: enabled };
      set({ saving: true, error: null });
      try {
        await database.put(PRIVACY_STORE, privacy);
        set({ privacy, error: null });
      } catch (error) {
        set({ error: errorMessage(error) });
        throw error;
      } finally {
        set({ saving: false });
      }
    },
    setPrivateNotifications: async (enabled) => {
      const privacy: LocalPrivacy = { ...get().privacy, privateNotifications: enabled };
      set({ saving: true, error: null });
      try {
        await database.put(PRIVACY_STORE, privacy);
        set({ privacy, error: null });
      } catch (error) {
        set({ error: errorMessage(error) });
        throw error;
      } finally {
        set({ saving: false });
      }
    },
  }));
}

export const usePrivacyStore = createPrivacyStore(getPlatform().database);
