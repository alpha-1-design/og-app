import type { OgItem } from '../types/OgItem';

export type SmartPlaylistId = 'liked' | 'recent' | 'recently-played' | 'most-played' | 'never-played' | 'decade-2020s' | 'decade-2010s';

export interface SmartPlaylist {
  id: SmartPlaylistId;
  label: string;
  description?: string;
  pick: (items: OgItem[]) => OgItem[];
}

const audio = (items: OgItem[]) => items.filter((item) => item.kind === 'audio' && !item.flags.hidden);

/** Only real release metadata counts; import date is not a release year. */
function metadataYear(item: OgItem): number {
  const raw = item.metadata.year ?? item.metadata.releaseYear ?? item.metadata.releaseDate ?? item.metadata.date;
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.floor(raw);
  if (typeof raw === 'string') {
    const match = /(?:^|\D)(19|20)\d{2}(?:\D|$)/.exec(raw);
    return match ? Number(match[0].replace(/\D/g, '')) : 0;
  }
  return 0;
}

export const SMART_PLAYLISTS: SmartPlaylist[] = [
  {
    id: 'liked',
    label: 'Liked',
    pick: (items) => audio(items).filter((item) => item.metadata.favorite === true),
  },
  {
    id: 'recent',
    label: 'Recently added',
    pick: (items) => [...audio(items)].sort((a, b) => b.createdAt - a.createdAt).slice(0, 50),
  },
  {
    id: 'recently-played',
    label: 'Recently played',
    pick: (items) =>
      audio(items)
        .filter((item) => typeof item.metadata.lastPlayedAt === 'number')
        .sort((a, b) => Number(b.metadata.lastPlayedAt) - Number(a.metadata.lastPlayedAt))
        .slice(0, 50),
  },
  {
    id: 'most-played',
    label: 'Most played',
    pick: (items) =>
      [...audio(items)]
        .filter((item) => (item.metadata.playCount as number | undefined) !== undefined)
        .sort((a, b) => Number(b.metadata.playCount ?? 0) - Number(a.metadata.playCount ?? 0))
        .slice(0, 50),
  },
  {
    id: 'never-played',
    label: 'Never played',
    pick: (items) => audio(items).filter((item) => !item.progress?.pos),
  },
  {
    id: 'decade-2020s',
    label: '2020s',
    description: 'Tracks with a release year from 2020 to 2029.',
    pick: (items) => audio(items).filter((item) => metadataYear(item) >= 2020 && metadataYear(item) < 2030),
  },
  {
    id: 'decade-2010s',
    label: '2010s',
    description: 'Tracks with a release year from 2010 to 2019.',
    pick: (items) => {
      const year = metadataYear;
      return audio(items).filter((item) => year(item) >= 2010 && year(item) < 2020);
    },
  },
];