import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_READER_PREFERENCES,
  loadReaderPreferences,
  saveReaderPreferences,
} from '../readerThemes';

describe('reader preferences', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('starts with a full-page fit and original page view', () => {
    expect(loadReaderPreferences()).toEqual(DEFAULT_READER_PREFERENCES);
  });

  it('migrates the old single theme setting', () => {
    window.localStorage.setItem('og.readerTheme', 'scroll');
    expect(loadReaderPreferences()).toEqual({ ...DEFAULT_READER_PREFERENCES, themeId: 'scroll' });
  });

  it('restores continuous reading mode', () => {
    window.localStorage.setItem('og.readerPreferences', JSON.stringify({ viewMode: 'continuous' }));
    expect(loadReaderPreferences().viewMode).toBe('continuous');
  });

  it('clamps stored preferences to safe values', () => {
    window.localStorage.setItem('og.readerPreferences', JSON.stringify({
      themeId: 'unknown',
      viewMode: 'nonsense',
      typeface: 'nonsense',
      fontSize: 999,
      lineHeight: 0.2,
      fitMode: 'nonsense',
    }));
    expect(loadReaderPreferences()).toEqual({
      themeId: 'paper',
      viewMode: 'page',
      typeface: 'classic',
      fontSize: 30,
      lineHeight: 1.35,
      fitMode: 'page',
    });
  });

  it('persists the full reading setup and the legacy theme key', () => {
    saveReaderPreferences({
      themeId: 'ancient',
      viewMode: 'reading',
      typeface: 'ancient',
      fontSize: 22,
      lineHeight: 1.9,
      fitMode: 'width',
    });
    expect(loadReaderPreferences()).toEqual({
      themeId: 'ancient',
      viewMode: 'reading',
      typeface: 'ancient',
      fontSize: 22,
      lineHeight: 1.9,
      fitMode: 'width',
    });
    expect(window.localStorage.getItem('og.readerTheme')).toBe('ancient');
  });
});
