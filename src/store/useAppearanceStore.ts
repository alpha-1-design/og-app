import { create } from 'zustand';
import type { DatabaseApi } from '../platform';
import { getPlatform } from '../platform/runtime';

export const THEMES = ['light', 'dark', 'oled'] as const;
export type Theme = (typeof THEMES)[number];

const APPEARANCE_STORE = 'app-settings';
const APPEARANCE_ID = 'appearance';
const DEFAULT_THEME: Theme = 'light';

interface AppearanceState {
  theme: Theme;
  loading: boolean;
  saving: boolean;
  error: string | null;
  load: () => Promise<void>;
  saveTheme: (theme: Theme) => Promise<void>;
}

function isTheme(value: unknown): value is Theme {
  return typeof value === 'string' && (THEMES as readonly string[]).includes(value);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function createAppearanceStore(database: DatabaseApi) {
  let loading: Promise<void> | null = null;

  return create<AppearanceState>()((set) => ({
    theme: DEFAULT_THEME,
    loading: false,
    saving: false,
    error: null,
    load: () => {
      if (loading) return loading;
      set({ loading: true, error: null });
      loading = (async () => {
        try {
          const stored = await database.get<unknown>(APPEARANCE_STORE, APPEARANCE_ID);
          if (stored === undefined) return;
          if (!stored || typeof stored !== 'object' || !('theme' in stored) || !isTheme(stored.theme)) {
            throw new TypeError('Saved appearance settings are invalid.');
          }
          set({ theme: stored.theme });
        } catch (error) {
          set({ error: errorMessage(error) });
          throw error;
        } finally {
          loading = null;
          set({ loading: false });
        }
      })();
      return loading;
    },
    saveTheme: async (theme) => {
      set({ saving: true, error: null });
      try {
        await database.put(APPEARANCE_STORE, { id: APPEARANCE_ID, theme });
        set({ theme, error: null });
      } catch (error) {
        set({ error: errorMessage(error) });
        throw error;
      } finally {
        set({ saving: false });
      }
    },
  }));
}

export const useAppearanceStore = createAppearanceStore(getPlatform().database);
