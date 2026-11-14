import type { OgItem } from '../types/OgItem';

export interface EpisodeGroup {
  key: string;
  series: string;
  season: number | null;
  episodes: OgItem[];
}

function metadataString(item: OgItem, keys: string[]): string {
  for (const key of keys) {
    const value = item.metadata[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
}

/** Groups series items by series + season, sorted by episode number when present. */
export function groupEpisodes(items: OgItem[]): EpisodeGroup[] {
  const groups = new Map<string, EpisodeGroup>();
  for (const item of items) {
    const series = metadataString(item, ['series', 'showName', 'album']);
    if (!series) continue;
    const seasonRaw = item.metadata.season;
    const season =
      typeof seasonRaw === 'number' ? seasonRaw : Number.parseInt(String(seasonRaw ?? ''), 10);
    const key = `${series}\u0000${Number.isFinite(season) ? season : '?'}`;
    const group = groups.get(key) ?? { key, series, season: Number.isFinite(season) ? season : null, episodes: [] };
    group.episodes.push(item);
    groups.set(key, group);
  }

  return [...groups.values()].map((group) => ({
    ...group,
    episodes: group.episodes.sort((a, b) => {
      const episodeA = Number(a.metadata.episode ?? Number.POSITIVE_INFINITY);
      const episodeB = Number(b.metadata.episode ?? Number.POSITIVE_INFINITY);
      return Number.isFinite(episodeA) && Number.isFinite(episodeB)
        ? episodeA - episodeB || a.title.localeCompare(b.title)
        : a.title.localeCompare(b.title);
    }),
  }));
}

export function statsLine(item: OgItem): string {
  const pick = (...keys: string[]) => {
    for (const key of keys) {
      const value = metadataString(item, [key]);
      if (value) return value;
    }
    return '';
  };
  const parts = [
    pick('videoCodec', 'codec'),
    metadataString(item, ['width']) && metadataString(item, ['height'])
      ? `${metadataString(item, ['width'])}x${metadataString(item, ['height'])}`
      : pick('resolution'),
    pick('bitrate', 'bitrateKbps'),
    pick('frameRate', 'fps'),
  ].filter(Boolean);
  return parts.join(' · ');
}

/** Non-destructive watch-state toggle backed by metadata.watched. */
export function setWatched(item: OgItem, watched: boolean, now = Date.now()): OgItem {
  if (watched) {
    return { ...item, metadata: { ...item.metadata, watched: true, watchedAt: now } };
  }
  const metadata: Record<string, unknown> = { ...item.metadata, watched: false };
  delete metadata.watchedAt;
  return { ...item, metadata };
}