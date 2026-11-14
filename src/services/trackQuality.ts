import type { OgItem } from '../types/OgItem';

export interface TrackQuality {
  lossless: boolean;
  hiRes: boolean;
}

const LOSSLESS_EXTENSIONS = new Set(['flac', 'wav', 'aiff', 'alac', 'ape', 'wv']);
const HI_RES_SAMPLE_RATE = 96_000;

function metadataNumber(item: OgItem, keys: string[]): number | undefined {
  for (const key of keys) {
    const value = item.metadata[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string') {
      const parsed = Number(value.replace(/[^\d.]/g, ''));
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
  }
  return undefined;
}

export function trackQuality(item: OgItem): TrackQuality {
  const extension = /\.([a-z0-9]+)$/i.exec(item.title)?.[1]?.toLowerCase() ?? '';
  const sampleRate = metadataNumber(item, ['sampleRate', 'sample_rate']);
  const bitDepth = metadataNumber(item, ['bitDepth', 'bit_depth']);
  return {
    lossless: LOSSLESS_EXTENSIONS.has(extension),
    hiRes: (sampleRate !== undefined && sampleRate >= HI_RES_SAMPLE_RATE) || (bitDepth !== undefined && bitDepth > 16),
  };
}