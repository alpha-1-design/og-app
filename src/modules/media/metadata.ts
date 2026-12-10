import type { OgItem } from '../../types/OgItem';

export function metadataText(item: OgItem, ...keys: string[]): string | undefined {
  for (const key of keys) {
    const value = item.metadata[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return undefined;
}

export function metadataNumber(item: OgItem, ...keys: string[]): number | undefined {
  for (const key of keys) {
    const value = item.metadata[key];
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return value;
  }
  return undefined;
}

export function metadataList(item: OgItem, ...keys: string[]): string[] {
  for (const key of keys) {
    const value = item.metadata[key];
    if (Array.isArray(value)) {
      const entries = value.filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0);
      if (entries.length) return entries;
    }
    if (typeof value === 'string' && value.trim()) {
      return value.split(/[,;|]/).map((entry) => entry.trim()).filter(Boolean);
    }
  }
  return [];
}

export function formatMediaTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remainder = total % 60;
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
    : `${minutes}:${String(remainder).padStart(2, '0')}`;
}

/** Date plus time, for provenance that would be ambiguous as a bare day. */
export function formatMediaTimestamp(value: unknown): string | undefined {
  const ms = typeof value === 'number'
    ? value
    : typeof value === 'string'
      ? Date.parse(value)
      : Number.NaN;
  if (!Number.isFinite(ms) || ms <= 0) return undefined;
  return new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

/** Where the audio came from, in the user's own terms where possible. */
export function mediaSource(item: OgItem): string | undefined {
  const volumeLabel = metadataText(item, 'volumeLabel');
  const storedVolume = metadataText(item, 'volume');
  const location = volumeLabel
    ?? (storedVolume === 'external_primary' ? 'Internal storage' : storedVolume ? 'SD card' : undefined);
  const withLocation = (detail?: string) => [location, detail].filter(Boolean).join(' · ') || undefined;
  const explicit = metadataText(item, 'downloadedFrom', 'source', 'origin', 'provider', 'sourceApp');
  if (explicit) return withLocation(explicit);
  const folder = metadataText(item, 'relativePath', 'folder', 'folderName');
  if (folder) {
    const rawParts = folder.split(/[\\/]/).filter(Boolean);
    const parts = rawParts.length > 1 && rawParts[rawParts.length - 1].includes('.')
      ? rawParts.slice(0, -1)
      : rawParts;
    const head = parts[0] ?? folder;
    const label = /whatsapp/i.test(head)
      ? 'WhatsApp'
      : /telegram/i.test(head)
        ? 'Telegram'
        : /downloads?/i.test(head)
          ? 'Downloads'
          : /music/i.test(head)
            ? 'Music library'
            : head;
    return withLocation(parts.length > 1 ? `${label} · ${parts.slice(1).join(' / ')}` : label);
  }
  if (item.sourceDevice === 'android') return withLocation('This device');
  if (item.sourceDevice === 'local') return withLocation('Added locally');
  return withLocation(item.sourceDevice || undefined);
}

/** Compact "source · added at" line for dense mobile rows. */
export function mediaProvenance(item: OgItem): string | undefined {
  const source = mediaSource(item);
  const added = formatMediaTimestamp(item.createdAt);
  return [source, added].filter(Boolean).join(' · ') || undefined;
}

export function mediaArtwork(item: OgItem): string | undefined {
  return metadataText(item, 'artwork', 'artworkUrl', 'cover', 'coverUrl', 'poster', 'posterUrl', 'thumbnail');
}

export function mediaDuration(item: OgItem): number | undefined {
  return metadataNumber(item, 'duration', 'durationSeconds');
}

export function mediaYear(item: OgItem): string | undefined {
  const year = metadataText(item, 'year', 'releaseYear');
  if (year) return year;
  return metadataText(item, 'releaseDate', 'date')?.match(/\b\d{4}\b/)?.[0];
}

export function mediaSize(size: number): string {
  if (!Number.isFinite(size) || size <= 0) return '';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const unit = Math.min(Math.floor(Math.log(size) / Math.log(1024)), units.length - 1);
  const value = size / (1024 ** unit);
  return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
}
