/**
 * Reading treatments for the document reader.
 *
 * Page view keeps the PDF canvas intact and changes only the desk, paper
 * texture and lens filter. Reading view reflows the extracted page text so the
 * typeface, size and spacing can change — that is what makes scroll and
 * ancient-text modes feel like a different way to read rather than a filter.
 */
export type ReaderThemeId =
  | 'paper'
  | 'aged'
  | 'sepia'
  | 'night'
  | 'ink'
  | 'scroll'
  | 'ancient'
  | 'dusk';

export type ReaderViewMode = 'page' | 'reading' | 'continuous';
export type ReaderTypeface = 'classic' | 'ancient' | 'modern' | 'mono';
export type ReaderFitMode = 'page' | 'width';

export interface ReaderTheme {
  id: ReaderThemeId;
  label: string;
  hint: string;
  /** Colour behind the page. */
  backdrop: string;
  /** CSS filter applied to a rendered PDF page. */
  filter: string;
  /** Multiplied texture drawn over a rendered page. */
  texture?: string;
  /** Page edge shadow. */
  shadow: string;
  /** Colour for reader chrome on the backdrop. */
  ink: string;
  /** Background used by reflowed reading text. */
  surface: string;
  /** Reflowed text colour. */
  text: string;
  /** Secondary text colour. */
  muted: string;
  /** Whether the page has rolled edges. */
  layout: 'sheet' | 'scroll';
  /** Optional typeface bias for this theme in reading view. */
  fontFamily?: string;
  letterSpacing?: string;
}

const PAPER_TEXTURE =
  'radial-gradient(120% 90% at 12% 6%, rgba(122, 88, 40, 0.10), transparent 42%),' +
  'radial-gradient(90% 70% at 88% 82%, rgba(102, 70, 28, 0.10), transparent 46%)';

const PARCHMENT_TEXTURE =
  'radial-gradient(120% 80% at 10% 4%, rgba(122, 82, 30, 0.24), transparent 40%),' +
  'radial-gradient(90% 70% at 88% 78%, rgba(98, 62, 20, 0.26), transparent 48%),' +
  'repeating-linear-gradient(92deg, rgba(104, 72, 30, 0.035) 0 2px, transparent 2px 7px),' +
  'linear-gradient(180deg, rgba(122, 88, 40, 0.06), rgba(76, 54, 22, 0.12))';

const NIGHT_TEXTURE =
  'radial-gradient(120% 80% at 20% 8%, rgba(56, 62, 52, 0.22), transparent 46%),' +
  'linear-gradient(180deg, rgba(24, 26, 22, 0.22), rgba(8, 9, 8, 0.38))';

export const READER_THEMES: Record<ReaderThemeId, ReaderTheme> = {
  paper: {
    id: 'paper',
    label: 'Paper',
    hint: 'Clean white sheet',
    backdrop: '#e9e4d8',
    filter: 'none',
    texture: PAPER_TEXTURE,
    shadow: '0 18px 40px -22px rgba(30, 24, 12, 0.55)',
    ink: '#2b2822',
    surface: '#fffdf8',
    text: '#28251f',
    muted: '#746d5f',
    layout: 'sheet',
  },
  aged: {
    id: 'aged',
    label: 'Old paper',
    hint: 'Warm, well-read pages',
    backdrop: '#d8cbb0',
    filter: 'sepia(0.32) saturate(0.92) contrast(0.95) brightness(1.02)',
    texture: PARCHMENT_TEXTURE,
    shadow: '0 20px 46px -24px rgba(48, 32, 10, 0.62)',
    ink: '#3b2f1d',
    surface: '#f3e6c8',
    text: '#3b2f1d',
    muted: '#766044',
    layout: 'sheet',
  },
  sepia: {
    id: 'sepia',
    label: 'Sepia',
    hint: 'Soft afternoon read',
    backdrop: '#e7dcc6',
    filter: 'sepia(0.5) saturate(1.05) contrast(0.97)',
    texture: 'linear-gradient(180deg, rgba(150, 112, 54, 0.10), rgba(110, 82, 40, 0.06))',
    shadow: '0 16px 36px -22px rgba(56, 40, 16, 0.5)',
    ink: '#4a3a24',
    surface: '#f6ecd8',
    text: '#4a3a24',
    muted: '#806a4c',
    layout: 'sheet',
  },
  night: {
    id: 'night',
    label: 'Night',
    hint: 'Low-light reading',
    backdrop: '#12120f',
    filter: 'invert(0.91) hue-rotate(180deg) brightness(0.96) contrast(0.95)',
    texture: NIGHT_TEXTURE,
    shadow: '0 18px 40px -22px rgba(0, 0, 0, 0.9)',
    ink: '#d9d3c4',
    surface: '#151612',
    text: '#ddd8cb',
    muted: '#9b968b',
    layout: 'sheet',
  },
  ink: {
    id: 'ink',
    label: 'Ink',
    hint: 'Monochrome focus',
    backdrop: '#cfcdc6',
    filter: 'grayscale(1) contrast(1.12) brightness(1.02)',
    texture: 'linear-gradient(180deg, rgba(60, 60, 58, 0.06), rgba(40, 40, 38, 0.10))',
    shadow: '0 16px 36px -22px rgba(20, 20, 18, 0.55)',
    ink: '#23231f',
    surface: '#f4f3ef',
    text: '#23231f',
    muted: '#6b6a64',
    layout: 'sheet',
  },
  scroll: {
    id: 'scroll',
    label: 'Scroll',
    hint: 'Parchment with rolled edges',
    backdrop: '#bda677',
    filter: 'sepia(0.2) saturate(1.05) contrast(0.98)',
    texture: PARCHMENT_TEXTURE,
    shadow: '0 24px 50px -24px rgba(58, 38, 12, 0.72)',
    ink: '#3d2c17',
    surface:
      'linear-gradient(90deg, #a97f47 0, #e7cd9b 7%, #faf0d6 22%, #faf0d6 78%, #e7cd9b 93%, #a97f47 100%)',
    text: '#3d2c17',
    muted: '#7a5e35',
    layout: 'scroll',
    fontFamily: "'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, serif",
  },
  ancient: {
    id: 'ancient',
    label: 'Ancient',
    hint: 'Papyrus and old ink',
    backdrop: '#a99470',
    filter: 'sepia(0.56) saturate(1.12) contrast(1.05) brightness(0.98)',
    texture:
      'radial-gradient(120% 80% at 8% 4%, rgba(92, 56, 18, 0.30), transparent 42%),' +
      'repeating-linear-gradient(96deg, rgba(94, 66, 28, 0.05) 0 3px, transparent 3px 9px),' +
      'linear-gradient(180deg, rgba(116, 80, 30, 0.08), rgba(58, 38, 12, 0.16))',
    shadow: '0 24px 54px -24px rgba(42, 26, 8, 0.78)',
    ink: '#372711',
    surface: '#e7d3a2',
    text: '#372711',
    muted: '#745a30',
    layout: 'scroll',
    fontFamily: "'Palatino Linotype', 'Book Antiqua', Palatino, Georgia, serif",
    letterSpacing: '0.035em',
  },
  dusk: {
    id: 'dusk',
    label: 'Dusk',
    hint: 'Warm dark reading',
    backdrop: '#17130f',
    filter: 'sepia(0.32) invert(0.9) hue-rotate(175deg) brightness(0.9) contrast(0.96)',
    texture: NIGHT_TEXTURE,
    shadow: '0 18px 40px -22px rgba(0, 0, 0, 0.9)',
    ink: '#e3d6c4',
    surface: '#1b1611',
    text: '#e7dccb',
    muted: '#a99a86',
    layout: 'sheet',
  },
};

export const READER_THEME_ORDER: ReaderThemeId[] = [
  'paper',
  'sepia',
  'aged',
  'scroll',
  'ancient',
  'night',
  'dusk',
  'ink',
];

export const READER_TYPEFACES: Record<
  ReaderTypeface,
  { label: string; fontFamily: string; letterSpacing: string }
> = {
  classic: {
    label: 'Classic',
    fontFamily: "'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, serif",
    letterSpacing: '0',
  },
  ancient: {
    label: 'Ancient',
    fontFamily: "'Palatino Linotype', 'Book Antiqua', Palatino, Georgia, serif",
    letterSpacing: '0.035em',
  },
  modern: {
    label: 'Modern',
    fontFamily: "'DM Sans Variable', Inter, system-ui, -apple-system, sans-serif",
    letterSpacing: '-0.01em',
  },
  mono: {
    label: 'Mono',
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
    letterSpacing: '0',
  },
};

export const READER_TYPEFACE_ORDER: ReaderTypeface[] = ['classic', 'ancient', 'modern', 'mono'];

export interface ReaderPreferences {
  themeId: ReaderThemeId;
  viewMode: ReaderViewMode;
  typeface: ReaderTypeface;
  fontSize: number;
  lineHeight: number;
  fitMode: ReaderFitMode;
}

export const DEFAULT_READER_PREFERENCES: ReaderPreferences = {
  themeId: 'paper',
  viewMode: 'page',
  typeface: 'classic',
  fontSize: 18,
  lineHeight: 1.75,
  fitMode: 'page',
};

const PREFERENCES_KEY = 'og.readerPreferences';
const LEGACY_THEME_KEY = 'og.readerTheme';

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function loadReaderPreferences(): ReaderPreferences {
  const fallback = { ...DEFAULT_READER_PREFERENCES };
  try {
    const stored = window.localStorage.getItem(PREFERENCES_KEY);
    if (stored) {
      const parsed = JSON.parse(stored) as Partial<ReaderPreferences>;
      return {
        themeId:
          typeof parsed.themeId === 'string' && parsed.themeId in READER_THEMES
            ? (parsed.themeId as ReaderThemeId)
            : fallback.themeId,
        viewMode: parsed.viewMode === 'reading' || parsed.viewMode === 'continuous'
          ? parsed.viewMode
          : 'page',
        typeface:
          typeof parsed.typeface === 'string' && parsed.typeface in READER_TYPEFACES
            ? (parsed.typeface as ReaderTypeface)
            : fallback.typeface,
        fontSize: Number.isFinite(parsed.fontSize)
          ? clamp(Math.round(parsed.fontSize as number), 14, 30)
          : fallback.fontSize,
        lineHeight: Number.isFinite(parsed.lineHeight)
          ? clamp(Number(parsed.lineHeight), 1.35, 2.1)
          : fallback.lineHeight,
        fitMode: parsed.fitMode === 'width' ? 'width' : 'page',
      };
    }
    const legacy = window.localStorage.getItem(LEGACY_THEME_KEY);
    if (legacy && legacy in READER_THEMES) return { ...fallback, themeId: legacy as ReaderThemeId };
  } catch {
    /* private mode can block storage; defaults are still usable */
  }
  return fallback;
}

export function saveReaderPreferences(preferences: ReaderPreferences): void {
  try {
    window.localStorage.setItem(PREFERENCES_KEY, JSON.stringify(preferences));
    window.localStorage.setItem(LEGACY_THEME_KEY, preferences.themeId);
  } catch {
    /* the choice simply will not survive a restart */
  }
}

/** Kept for callers that only need the older single-value API. */
export function loadReaderTheme(): ReaderThemeId {
  return loadReaderPreferences().themeId;
}

/** Kept for callers that only need the older single-value API. */
export function saveReaderTheme(id: ReaderThemeId): void {
  saveReaderPreferences({ ...loadReaderPreferences(), themeId: id });
}
