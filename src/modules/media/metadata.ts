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
