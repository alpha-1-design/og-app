import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OgItem } from '../../types/OgItem';
import {
  artworkForItem,
  COVER_STYLES,
  generateCoverDataUrl,
  generateCoverSvg,
  hasStoredArtwork,
  type CoverArtStyle,
} from '../coverArt';
import { fallbackPalette } from '../artworkPalette';
import { fallbackWaveform, loadWaveformResult, WAVEFORM_BARS } from '../waveform';

const track = (overrides: Partial<OgItem> = {}): OgItem => ({
  id: 'visual-track',
  kind: 'audio',
  title: 'Midnight Loop',
  mime: 'audio/wav',
  size: 1,
  blobKey: null,
  sourcePath: 'https://example.test/song.wav',
  sourceDevice: 'test',
  createdAt: 1,
  modifiedAt: 1,
  tags: [],
  collections: [],
  flags: { pinned: false, hidden: false, vault: false },
  metadata: {},
  ...overrides,
});

describe('generated cover art', () => {
  it('creates a stable SVG data URL from item identity', () => {
    const first = generateCoverDataUrl(track());
    const second = generateCoverDataUrl(track());
    expect(first).toBe(second);
    expect(first.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
    expect(decodeURIComponent(first)).toContain('Midnight Loop');
  });

  it('gives different tracks different artwork', () => {
    expect(generateCoverDataUrl(track({ id: 'one' }))).not.toBe(generateCoverDataUrl(track({ id: 'two' })));
  });

  it('gives different files their own colour family, not one blue-violet palette', () => {
    const hues = ['one', 'two', 'three', 'four', 'five'].map((id) => {
      const svg = generateCoverSvg(track({ id }), 'galaxy');
      return svg.match(/hsl\((\d+)/)?.[1];
    });
    expect(new Set(hues).size).toBe(5);
    expect(hues.some((hue) => Number(hue) < 180)).toBe(true);
    expect(hues.some((hue) => Number(hue) > 180)).toBe(true);
  });

  it('renders a distinct local style for every cover option', () => {
    const svgs = COVER_STYLES.map((style) => generateCoverSvg(track(), style));
    const rendered = (style: CoverArtStyle) => generateCoverSvg(track(), style);
    expect(new Set(svgs).size).toBe(COVER_STYLES.length);
    expect(rendered('galaxy')).toContain('radialGradient id="core"');
    expect(rendered('blackhole')).toContain('linearGradient id="disk"');
    expect(rendered('moon')).toContain('circle cx="300" cy="260" r="166"');
    expect(rendered('nebula')).toContain('radialGradient id="cloudA"');
    expect(rendered('aurora')).toContain('radialGradient id="glow"');
    expect(rendered('grid')).toContain('linearGradient id="sky"');
    expect(rendered('riso')).toContain('pattern id="dots"');
    expect(rendered('signal')).toContain('<rect x="34"');
  });

  it('omits baked-in corner labels in clean mode for overlays and posters', () => {
    for (const style of COVER_STYLES) {
      const clean = generateCoverSvg(track({ title: 'Holiday Photos.zip', kind: 'archive' }), style, { clean: true });
      expect(clean).not.toContain('Holiday Photos.zip');
      expect(clean).not.toContain('>ARCHIVE<');
    }
  });

  it('only marks stored artwork as saved artwork', () => {
    expect(hasStoredArtwork(track())).toBe(false);
    expect(hasStoredArtwork(track({ metadata: { artwork: 'data:image/png;base64,AAA' } }))).toBe(true);
    expect(artworkForItem(track())).toContain('data:image/svg+xml');
  });
});

describe('player visuals', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('produces a deterministic waveform with a usable number of bars', () => {
    const first = fallbackWaveform('same-seed');
    const second = fallbackWaveform('same-seed');
    expect(first).toHaveLength(WAVEFORM_BARS);
    expect(first).toEqual(second);
    expect(first.every((value) => value >= 0.12 && value <= 1)).toBe(true);
    expect(fallbackWaveform('other-seed')).not.toEqual(first);
  });

  it('labels an unmeasurable waveform as a preview instead of real peaks', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('unavailable')));
    const result = await loadWaveformResult('https://example.test/unavailable.wav?v=2', 'seed', 8);
    expect(result.estimated).toBe(true);
    expect(result.bars).toHaveLength(8);
  });

  it('produces readable fallback palette colours', () => {
    const palette = fallbackPalette('same-seed');
    expect(palette.primary).toMatch(/^#[0-9a-f]{6}$/i);
    expect(palette.secondary).toMatch(/^#[0-9a-f]{6}$/i);
    expect(palette.glow).toContain('rgba(');
    expect(palette.aura).toContain('rgba(');
    expect(palette.haze).toContain('rgba(');
    expect(palette.veil).toContain('rgba(');
    expect(palette.depth).toContain('rgba(');
    expect(fallbackPalette('same-seed')).toEqual(palette);
  });
});
