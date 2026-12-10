import { create } from 'zustand';
import { appConfig } from '../config/appConfig';
import type { DatabaseApi } from '../platform';
import { getPlatform } from '../platform/runtime';
import { COVER_STYLES, type CoverArtStyle } from '../services/coverArt';

export const THEMES = ['light', 'dark', 'oled'] as const;
export type Theme = (typeof THEMES)[number];

const APPEARANCE_STORE = 'app-settings';
const APPEARANCE_ID = 'appearance';
// OG is a dark-first app: the library, reader and player are all designed for
// a dim room, and a first launch used to flash a warm light palette.
const DEFAULT_THEME: Theme = 'dark';
const DEFAULT_COVER_STYLE: CoverArtStyle = 'galaxy';

/** Mirrored into localStorage so index.html can paint the right palette before the bundle runs. */
export const THEME_MIRROR_KEY = 'og.theme';

interface AppearanceState {
  theme: Theme;
  coverStyle: CoverArtStyle;
  loading: boolean;
  saving: boolean;
  error: string | null;
  load: () => Promise<void>;
  saveTheme: (theme: Theme) => Promise<void>;
  saveCoverStyle: (style: CoverArtStyle) => Promise<void>;
}

function isTheme(value: unknown): value is Theme {
  return typeof value === 'string' && (THEMES as readonly string[]).includes(value);
}

function isCoverStyle(value: unknown): value is CoverArtStyle {
  return typeof value === 'string' && (COVER_STYLES as readonly string[]).includes(value);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function configuredTheme(): Theme {
  const configured = appConfig.ui.defaultTheme.trim().toLowerCase();
  return isTheme(configured) ? configured : DEFAULT_THEME;
}

export function readMirroredTheme(): Theme | null {
  try {
    const stored = localStorage.getItem(THEME_MIRROR_KEY);
    return isTheme(stored) ? stored : null;
  } catch {
    return null;
  }
}

export function writeMirroredTheme(theme: Theme): void {
  try {
    localStorage.setItem(THEME_MIRROR_KEY, theme);
  } catch {
    // Private mode or blocked storage: the database stays the source of truth.
  }
}

export function createAppearanceStore(database: DatabaseApi) {
  let loading: Promise<void> | null = null;

  return create<AppearanceState>()((set, get) => ({
    // The mirror answers instantly, so the first React paint already matches.
    theme: readMirroredTheme() ?? configuredTheme(),
    coverStyle: DEFAULT_COVER_STYLE,
    loading: false,
    saving: false,
    error: null,
    load: () => {
      if (loading) return loading;
      set({ loading: true, error: null });
      loading = (async () => {
        try {
          const stored = await database.get<unknown>(APPEARANCE_STORE, APPEARANCE_ID);
          if (stored === undefined) {
            writeMirroredTheme(configuredTheme());
            return;
          }
          if (!stored || typeof stored !== 'object' || !('theme' in stored) || !isTheme(stored.theme)) {
            throw new TypeError('Saved appearance settings are invalid.');
          }
          const coverStyle = 'coverStyle' in stored && isCoverStyle(stored.coverStyle)
            ? stored.coverStyle
            : DEFAULT_COVER_STYLE;
          writeMirroredTheme(stored.theme);
          set({ theme: stored.theme, coverStyle });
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
        await database.put(APPEARANCE_STORE, {
          id: APPEARANCE_ID,
          theme,
          coverStyle: get().coverStyle,
        });
        writeMirroredTheme(theme);
        set({ theme, error: null });
      } catch (error) {
        set({ error: errorMessage(error) });
        throw error;
      } finally {
        set({ saving: false });
      }
    },
    saveCoverStyle: async (coverStyle) => {
      set({ saving: true, error: null });
      try {
        await database.put(APPEARANCE_STORE, {
          id: APPEARANCE_ID,
          theme: get().theme,
          coverStyle,
        });
        set({ coverStyle, error: null });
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
