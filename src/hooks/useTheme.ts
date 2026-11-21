import { useCallback, useEffect } from 'react';
import { appConfig } from '../config/appConfig';
import { THEMES, type Theme, useAppearanceStore } from '../store/useAppearanceStore';

export { THEMES };
export type { Theme };

const LEGACY_THEMES: Record<string, Theme> = {
  obsidian: 'dark',
  'obsidian-aurora': 'oled',
};

function isTheme(value: string): value is Theme {
  return (THEMES as readonly string[]).includes(value);
}

export function resolveTheme(value?: string | null): Theme {
  const requested = (value ?? '').trim().toLowerCase();
  if (isTheme(requested)) return requested;

  const configured = appConfig.ui.defaultTheme.trim().toLowerCase();
  if (isTheme(configured)) return configured;

  return LEGACY_THEMES[requested] ?? LEGACY_THEMES[configured] ?? 'dark';
}

const THEME_BACKGROUNDS: Record<Theme, string> = {
  light: '#f3f1ea',
  dark: '#121311',
  oled: '#080908',
};

function applyTheme(theme: Theme) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme === 'light' ? 'light' : 'dark';
  root.style.backgroundColor = THEME_BACKGROUNDS[theme];
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_BACKGROUNDS[theme]);
}

export function useTheme() {
  const theme = useAppearanceStore((s) => s.theme);
  const saveTheme = useAppearanceStore((s) => s.saveTheme);
  const resolved = resolveTheme(theme);

  useEffect(() => {
    applyTheme(resolved);
  }, [resolved]);

  useEffect(() => {
    void useAppearanceStore.getState().load().catch(() => undefined);
  }, []);

  const changeTheme = useCallback(
    async (next: Theme) => {
      await saveTheme(next);
      applyTheme(next);
    },
    [saveTheme],
  );

  return { theme: resolved, setTheme: changeTheme };
}
