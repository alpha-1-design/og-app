/**
 * Page treatments for the reader. A PDF page is a fixed white canvas, so the
 * "paper" is built from a canvas filter plus a multiplied texture layer and a
 * desk colour behind the page. Everything is CSS on top of the rendered page:
 * no re-rendering and no loss of text fidelity.
 */
export type ReaderThemeId = 'paper' | 'aged' | 'sepia' | 'night' | 'ink';

export interface ReaderTheme {
  id: ReaderThemeId;
  label: string;
  /** Desk colour behind the page. */
  backdrop: string;
  /** CSS filter applied to the rendered page canvas. */
  filter: string;
  /** Multiplied texture drawn over the page. */
  texture?: string;
  /** Page edge shadow. */
  shadow: string;
  /** Colour used for reader chrome text against the backdrop. */
  ink: string;
}

export const READER_THEMES: Record<ReaderThemeId, ReaderTheme> = {
  paper: {
    id: 'paper',
    label: 'Paper',
    backdrop: '#e9e4d8',
    filter: 'none',
    shadow: '0 18px 40px -22px rgba(30, 24, 12, 0.55)',
    ink: '#2b2822',
  },
  aged: {
    id: 'aged',
    label: 'Old paper',
    backdrop: '#d8cbb0',
    filter: 'sepia(0.32) saturate(0.92) contrast(0.95) brightness(1.02)',
    texture:
      'radial-gradient(120% 90% at 12% 6%, rgba(122, 88, 40, 0.20), transparent 42%),' +
      'radial-gradient(90% 70% at 88% 82%, rgba(102, 70, 28, 0.22), transparent 46%),' +
      'radial-gradient(60% 50% at 62% 28%, rgba(140, 104, 52, 0.12), transparent 55%),' +
      'linear-gradient(180deg, rgba(120, 88, 40, 0.06), rgba(76, 54, 22, 0.10))',
    shadow: '0 20px 46px -24px rgba(48, 32, 10, 0.62)',
    ink: '#3b2f1d',
  },
  sepia: {
    id: 'sepia',
    label: 'Sepia',
    backdrop: '#e7dcc6',
    filter: 'sepia(0.5) saturate(1.05) contrast(0.97)',
    texture: 'linear-gradient(180deg, rgba(150, 112, 54, 0.10), rgba(110, 82, 40, 0.06))',
    shadow: '0 16px 36px -22px rgba(56, 40, 16, 0.5)',
    ink: '#4a3a24',
  },
  night: {
    id: 'night',
    label: 'Night',
    backdrop: '#12120f',
    filter: 'invert(0.91) hue-rotate(180deg) brightness(0.96) contrast(0.95)',
    texture: 'linear-gradient(180deg, rgba(24, 26, 22, 0.32), rgba(10, 11, 9, 0.42))',
    shadow: '0 18px 40px -22px rgba(0, 0, 0, 0.9)',
    ink: '#d9d3c4',
  },
  ink: {
    id: 'ink',
    label: 'Ink',
    backdrop: '#cfcdc6',
    filter: 'grayscale(1) contrast(1.12) brightness(1.02)',
    texture: 'linear-gradient(180deg, rgba(60, 60, 58, 0.06), rgba(40, 40, 38, 0.10))',
    shadow: '0 16px 36px -22px rgba(20, 20, 18, 0.55)',
    ink: '#23231f',
  },
};

export const READER_THEME_ORDER: ReaderThemeId[] = ['paper', 'aged', 'sepia', 'night', 'ink'];

const STORAGE_KEY = 'og.readerTheme';

export function loadReaderTheme(): ReaderThemeId {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored && stored in READER_THEMES) return stored as ReaderThemeId;
  } catch {
    /* private mode can block storage; the default is fine */
  }
  return 'paper';
}

export function saveReaderTheme(id: ReaderThemeId): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, id);
  } catch {
    /* the choice simply will not survive a restart */
  }
}
