import { create } from 'zustand';
import type { DatabaseApi } from '../platform';
import { getPlatform } from '../platform/runtime';
import { isProfileAvatarId, type LocalProfile, type ProfileAvatarId } from '../types/Profile';

const PROFILE_STORE = 'app-settings';
const PROFILE_ID = 'local-profile';
const DEFAULT_PROFILE: LocalProfile = {
  id: PROFILE_ID,
  displayName: '',
  avatarId: 'aurora',
};

interface ProfileState {
  profile: LocalProfile;
  loading: boolean;
  saving: boolean;
  error: string | null;
  load: () => Promise<void>;
  save: (displayName: string, avatarId: ProfileAvatarId) => Promise<void>;
}

function isLocalProfile(value: unknown): value is LocalProfile {
  if (!value || typeof value !== 'object') return false;
  const profile = value as Record<string, unknown>;
  return profile.id === PROFILE_ID
    && typeof profile.displayName === 'string'
    && isProfileAvatarId(profile.avatarId);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function createProfileStore(database: DatabaseApi) {
  return create<ProfileState>()((set) => ({
    profile: DEFAULT_PROFILE,
    loading: false,
    saving: false,
    error: null,
    load: async () => {
      set({ loading: true, error: null });
      try {
        const stored = await database.get<unknown>(PROFILE_STORE, PROFILE_ID);
        if (stored !== undefined && !isLocalProfile(stored)) {
          throw new TypeError('Saved profile data is invalid.');
        }
        set({ profile: stored === undefined ? DEFAULT_PROFILE : stored, error: null });
      } catch (error) {
        set({ error: errorMessage(error) });
        throw error;
      } finally {
        set({ loading: false });
      }
    },
    save: async (displayName, avatarId) => {
      const profile: LocalProfile = {
        id: PROFILE_ID,
        displayName: displayName.trim().slice(0, 40),
        avatarId,
      };
      set({ saving: true, error: null });
      try {
        await database.put(PROFILE_STORE, profile);
        set({ profile, error: null });
      } catch (error) {
        set({ error: errorMessage(error) });
        throw error;
      } finally {
        set({ saving: false });
      }
    },
  }));
}

export const useProfileStore = createProfileStore(getPlatform().database);
