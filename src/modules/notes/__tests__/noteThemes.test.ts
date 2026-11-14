import { describe, expect, it } from 'vitest';
import { NOTE_THEMES, noteTheme, noteThemeStyle } from '../noteThemes';

describe('noteThemes', () => {
  it('resolves a preset by id and falls back to plain', () => {
    expect(noteTheme('paper').label).toBe('Paper');
    expect(noteTheme('neon')).toEqual(NOTE_THEMES[0]);
    expect(noteTheme(undefined)).toEqual(NOTE_THEMES[0]);
  });

  it('keeps text colours untouched for the plain preset', () => {
    expect(noteThemeStyle(NOTE_THEMES[0])).toEqual({ background: 'transparent' });
  });

  it('applies readable text overrides for coloured presets', () => {
    const style = noteThemeStyle(noteTheme('dusk')) as Record<string, string>;
    expect(style['--og-text']).toBe('#f2e8ff');
    expect(style['--og-muted']).toBe('#b9a6d6');
    expect(style.background).toContain('linear-gradient');
  });
});
