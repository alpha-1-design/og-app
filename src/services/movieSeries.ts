import type { OgItem } from '../types/OgItem';
import { mediaArtwork, metadataText } from '../modules/media/metadata';

export interface MovieSeries {
  name: string;
  episodes: OgItem[];
  seasons: number[];
  /** The episode whose artwork best represents the series: a real poster when one exists. */
  artworkItem: OgItem;
}

/** The series a video belongs to, or null for a standalone film. */
export function seriesName(item: OgItem): string | null {
  return metadataText(item, 'series', 'showName', 'album') ?? null;
}

function seasonOf(item: OgItem): number | null {
  const raw = item.metadata.season;
  const season = typeof raw === 'number' ? raw : Number.parseInt(String(raw ?? ''), 10);
  return Number.isFinite(season) ? season : null;
}

function compareEpisodes(a: OgItem, b: OgItem): number {
  const seasonA = seasonOf(a) ?? Number.POSITIVE_INFINITY;
  const seasonB = seasonOf(b) ?? Number.POSITIVE_INFINITY;
  if (seasonA !== seasonB) return seasonA - seasonB;
  const episodeA = Number(a.metadata.episode ?? Number.POSITIVE_INFINITY);
  const episodeB = Number(b.metadata.episode ?? Number.POSITIVE_INFINITY);
  if (Number.isFinite(episodeA) && Number.isFinite(episodeB) && episodeA !== episodeB) return episodeA - episodeB;
  return a.title.localeCompare(b.title);
}

/**
 * Groups episodes by series, most episodes first, so the circular series
 * banners and the Series view show the same shows in the same order.
 */
export function buildSeries(films: OgItem[]): MovieSeries[] {
  const map = new Map<string, OgItem[]>();
  for (const film of films) {
    const name = seriesName(film);
    if (!name) continue;
    const existing = map.get(name);
    if (existing) existing.push(film);
    else map.set(name, [film]);
  }
  return [...map.entries()]
    .map(([name, episodes]) => {
      const sorted = [...episodes].sort(compareEpisodes);
      return {
        name,
        episodes: sorted,
        seasons: [...new Set(sorted.map(seasonOf).filter((season): season is number => season !== null))].sort((a, b) => a - b),
        artworkItem: sorted.find((episode) => Boolean(mediaArtwork(episode))) ?? sorted[0],
      };
    })
    .sort((a, b) => b.episodes.length - a.episodes.length || a.name.localeCompare(b.name));
}
