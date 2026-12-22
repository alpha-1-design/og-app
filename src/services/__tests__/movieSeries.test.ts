import { describe, expect, it } from 'vitest';
import type { OgItem } from '../../types/OgItem';
import { buildSeries, seriesName } from '../movieSeries';

function video(id: string, metadata: Record<string, unknown> = {}): OgItem {
  return {
    id,
    kind: 'video',
    title: id,
    mime: 'video/mp4',
    size: 1024,
    blobKey: null,
    sourceDevice: 'phone',
    createdAt: 0,
    modifiedAt: 0,
    tags: [],
    collections: [],
    flags: { pinned: false, hidden: false, vault: false },
    metadata,
  };
}

describe('movieSeries', () => {
  it('reads the series from series, showName or album metadata', () => {
    expect(seriesName(video('a', { series: 'Night Signals' }))).toBe('Night Signals');
    expect(seriesName(video('b', { showName: 'Paper Lanterns' }))).toBe('Paper Lanterns');
    expect(seriesName(video('c', { album: 'Local Tapes' }))).toBe('Local Tapes');
    expect(seriesName(video('d', { year: 2016 }))).toBeNull();
  });

  it('groups episodes by series, ordered by season and episode, most prolific first', () => {
    const series = buildSeries([
      video('solo', { title: 'Arrival', year: 2016 }),
      video('e2', { series: 'Night Signals', season: 1, episode: 2 }),
      video('s2', { series: 'Night Signals', season: 2, episode: 1 }),
      video('e1', { series: 'Night Signals', season: 1, episode: 1 }),
      video('p1', { showName: 'Paper Lanterns', season: 1, episode: 1 }),
    ]);

    expect(series.map((entry) => entry.name)).toEqual(['Night Signals', 'Paper Lanterns']);
    const night = series[0];
    expect(night.episodes.map((episode) => episode.id)).toEqual(['e1', 'e2', 's2']);
    expect(night.seasons).toEqual([1, 2]);
    expect(night.artworkItem.id).toBe('e1');
  });

  it('prefers an episode with real artwork as the series portrait', () => {
    const series = buildSeries([
      video('e1', { series: 'Night Signals', season: 1, episode: 1 }),
      video('e2', { series: 'Night Signals', season: 1, episode: 2, artwork: 'data:image/jpeg;base64,AAA' }),
    ]);
    expect(series[0].artworkItem.id).toBe('e2');
  });

  it('returns nothing when no video has series metadata', () => {
    expect(buildSeries([video('film', { year: 2016 })])).toEqual([]);
  });
});
