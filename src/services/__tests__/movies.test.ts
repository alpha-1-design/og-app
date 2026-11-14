import { describe, expect, it } from 'vitest';
import type { OgItem } from '../../types/OgItem';
import { groupEpisodes, setWatched, statsLine } from '../movies';

const video = (overrides: Partial<OgItem> = {}): OgItem => ({
  id: 'v1',
  kind: 'video',
  title: 'Episode 2',
  mime: 'video/mp4',
  size: 1_000_000,
  blobKey: null,
  sourceDevice: 'local',
  createdAt: 1,
  modifiedAt: 2,
  tags: [],
  collections: [],
  flags: { pinned: false, hidden: false, vault: false },
  metadata: {},
  ...overrides,
});

describe('groupEpisodes', () => {
  it('groups by series and season, ordered by episode number', () => {
    const items = [
      video({ id: 'e2', title: 'E2', metadata: { series: 'Show', season: 1, episode: 2 } }),
      video({ id: 'e1', title: 'E1', metadata: { series: 'Show', season: 1, episode: 1 } }),
      video({ id: 's2', title: 'S2', metadata: { series: 'Show', season: 2, episode: 1 } }),
    ];
    const groups = groupEpisodes(items);
    expect(groups.map((group) => [group.series, group.season, group.episodes.map((entry) => entry.id)])).toEqual([
      ['Show', 1, ['e1', 'e2']],
      ['Show', 2, ['s2']],
    ]);
  });

  it('ignores standalone videos without series metadata', () => {
    expect(groupEpisodes([video({ id: 'solo' })])).toEqual([]);
  });
});

describe('statsLine', () => {
  it('joins codec, resolution, bitrate and fps when present', () => {
    const item = video({ metadata: { videoCodec: 'h264', width: '1920', height: '1080', bitrateKbps: '8000', fps: '24' } });
    expect(statsLine(item)).toBe('h264 · 1920x1080 · 8000 · 24');
  });

  it('returns an empty string without technical metadata', () => {
    expect(statsLine(video())).toBe('');
  });
});

describe('setWatched', () => {
  it('marks and unmarks without losing other metadata', () => {
    const marked = setWatched(video({ metadata: { genres: 'Drama' } }), true);
    expect(marked.metadata.watched).toBe(true);
    expect(typeof marked.metadata.watchedAt).toBe('number');
    const cleared = setWatched(marked, false);
    expect(cleared.metadata.watched).toBe(false);
    expect(cleared.metadata.genres).toBe('Drama');
    expect('watchedAt' in cleared.metadata).toBe(false);
  });
});