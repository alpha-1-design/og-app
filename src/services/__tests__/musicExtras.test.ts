import { describe, expect, it } from 'vitest';
import type { OgItem } from '../../types/OgItem';
import { parseLyrics, activeLyricLine } from '../lyrics';
import { trackQuality } from '../trackQuality';
import { SMART_PLAYLISTS } from '../smartPlaylists';

const track = (overrides: Partial<OgItem> = {}): OgItem => ({
  id: 't1',
  kind: 'audio',
  title: 'song.flac',
  mime: 'audio/flac',
  size: 30_000_000,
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

describe('parseLyrics', () => {
  it('parses mm:ss.xx timestamps and sorts lines', () => {
    const lines = parseLyrics('[02:03.50]Second\n[00:01.00]First');
    expect(lines).toEqual([
      { atMs: 1000, text: 'First' },
      { atMs: 123_500, text: 'Second' },
    ]);
  });

  it('ignores tag-only rows', () => {
    expect(parseLyrics('[ar:Artist]\n[00:10.00]Hello')).toEqual([{ atMs: 10_000, text: 'Hello' }]);
  });
});

describe('activeLyricLine', () => {
  const lines = parseLyrics('[00:01.00]One\n[00:03.00]Two');

  it('returns the last line started before the position', () => {
    expect(activeLyricLine(lines, 1500)).toBe(0);
    expect(activeLyricLine(lines, 3500)).toBe(1);
  });

  it('is -1 before the first line', () => {
    expect(activeLyricLine(lines, 0)).toBe(-1);
  });
});

describe('trackQuality', () => {
  it('detects lossless by extension', () => {
    expect(trackQuality(track()).lossless).toBe(true);
    expect(trackQuality(track({ title: 'song.mp3' })).lossless).toBe(false);
  });

  it('detects hi-res by sample rate or bit depth', () => {
    expect(trackQuality(track({ metadata: { sampleRate: 192000 } })).hiRes).toBe(true);
    expect(trackQuality(track({ metadata: { bitDepth: 24 } })).hiRes).toBe(true);
    expect(trackQuality(track({ metadata: { sampleRate: 44100 } })).hiRes).toBe(false);
  });
});

describe('SMART_PLAYLISTS', () => {
  const items = [
    track({ id: 'a', title: 'a.mp3', createdAt: 5, metadata: { playCount: 10, year: 2022 } }),
    track({ id: 'b', title: 'b.mp3', createdAt: 9, progress: { pos: 30, updatedAt: 2 }, metadata: { year: 2015 } }),
    track({ id: 'c', title: 'c.mp3', createdAt: 1, metadata: {} }),
  ];

  it('plays most-played ordered by play count', () => {
    expect(SMART_PLAYLISTS.find((playlist) => playlist.id === 'most-played')?.pick(items).map((item) => item.id)).toEqual(['a']);
  });

  it('finds never-played tracks', () => {
    expect(SMART_PLAYLISTS.find((playlist) => playlist.id === 'never-played')?.pick(items).map((item) => item.id)).toEqual(['a', 'c']);
  });

  it('filters by decade from metadata year', () => {
    expect(SMART_PLAYLISTS.find((playlist) => playlist.id === 'decade-2010s')?.pick(items).map((item) => item.id)).toEqual(['b']);
    expect(SMART_PLAYLISTS.find((playlist) => playlist.id === 'decade-2020s')?.pick(items).map((item) => item.id)).toEqual(['a']);
  });

  it('does not treat import time as a release decade', () => {
    expect(SMART_PLAYLISTS.find((playlist) => playlist.id === 'decade-2020s')?.pick([
      track({ id: 'fresh', createdAt: Date.now(), metadata: {} }),
    ])).toEqual([]);
  });

  it('explains both decade smart playlists in the UI', () => {
    const decades = SMART_PLAYLISTS.filter((playlist) => playlist.id.startsWith('decade-'));
    expect(decades).toHaveLength(2);
    expect(decades.every((playlist) => Boolean(playlist.description))).toBe(true);
  });
});