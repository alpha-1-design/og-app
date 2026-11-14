import type { CSSProperties } from 'react';

export interface NoteTheme {
  id: string;
  label: string;
  swatch: string;
  background: string;
  text?: string;
  muted?: string;
}

export const NOTE_THEMES: NoteTheme[] = [
  { id: 'plain', label: 'Plain', swatch: 'var(--og-bg)', background: 'transparent' },
  {
    id: 'paper',
    label: 'Paper',
    swatch: 'linear-gradient(180deg,#f7f2e6,#ece4d2)',
    background: 'linear-gradient(180deg,#f7f2e6,#efe7d5)',
    text: '#2c2415',
    muted: '#6f6350',
  },
  {
    id: 'ink',
    label: 'Ink',
    swatch: 'linear-gradient(180deg,#15151c,#0a0a0f)',
    background: 'linear-gradient(180deg,#15151c,#0b0b10)',
    text: '#ececf4',
    muted: '#9a9aad',
  },
  {
    id: 'dusk',
    label: 'Dusk',
    swatch: 'linear-gradient(160deg,#33204a,#150a24)',
    background: 'linear-gradient(160deg,#33204a,#160b26)',
    text: '#f2e8ff',
    muted: '#b9a6d6',
  },
  {
    id: 'forest',
    label: 'Forest',
    swatch: 'linear-gradient(160deg,#14301f,#08130c)',
    background: 'linear-gradient(160deg,#14301f,#091510)',
    text: '#e2f4e7',
    muted: '#9dc3a9',
  },
  {
    id: 'ember',
    label: 'Ember',
    swatch: 'linear-gradient(160deg,#43231a,#1d0d07)',
    background: 'linear-gradient(160deg,#43231a,#1e0e08)',
    text: '#ffe6d8',
    muted: '#d6ab94',
  },
];

export function noteTheme(id: unknown): NoteTheme {
  return NOTE_THEMES.find((theme) => theme.id === id) ?? NOTE_THEMES[0];
}

export function noteThemeStyle(theme: NoteTheme): CSSProperties {
  const style: CSSProperties & Record<string, string> = { background: theme.background };
  if (theme.text) {
    style['--og-text'] = theme.text;
    style['--og-text-2'] = theme.text;
    style['--og-muted'] = theme.muted ?? theme.text;
  }
  return style;
}
