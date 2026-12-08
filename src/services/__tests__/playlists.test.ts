import { describe, expect, it } from 'vitest';
import type { OgItem } from '../../types/OgItem';
import type { Playlist } from '../../types/Playlist';
import {
  addTracks,
  describePlaylist,
  makePlaylist,
  playlistNameError,
  playlistTracks,
  removeTrack,
  renamePlaylist,
  sanitizePlaylist,
} from '../playlists';

function item(id: string): OgItem {
  return {
    id,
    kind: 'audio',
    title: id,
    mime: 'audio/mpeg',
    size: 1,
    blobKey: null,
    sourceDevice: 'android',
    createdAt: 1,
    modifiedAt: 1,
    tags: [],
    collections: [],
    flags: { pinned: false, hidden: false, vault: false },
    metadata: {},
  };
}

const playlist = (overrides: Partial<Playlist> = {}): Playlist => ({
  ...makePlaylist('Road trip', 'p1', 10),
  ...overrides,
});

describe('playlists', () => {
  it('keeps playlist order and skips tracks that left the library', () => {
    const list = playlist({ itemIds: ['b', 'gone', 'a'] });
    expect(playlistTracks(list, [item('a'), item('b')]).map((track) => track.id)).toEqual(['b', 'a']);
  });

  it('adds only new tracks and removes one without touching the rest', () => {
    const added = addTracks(playlist({ itemIds: ['a'] }), ['a', 'b', 'c'], 20);
    expect(added.itemIds).toEqual(['a', 'b', 'c']);
    expect(added.updatedAt).toBe(20);
    expect(removeTrack(added, 'b', 30).itemIds).toEqual(['a', 'c']);
    expect(removeTrack(added, 'zzz')).toBe(added);
  });

  it('rejects empty and duplicate names, ignoring the playlist being renamed', () => {
    expect(playlistNameError('  ', [])).toMatch(/name/i);
    expect(playlistNameError('road TRIP', [playlist()])).toMatch(/already/i);
    expect(playlistNameError('road TRIP', [playlist()], 'p1')).toBeNull();
  });

  it('renames and trims a playlist', () => {
    expect(renamePlaylist(playlist(), '  Gym  ', 5)).toMatchObject({ name: 'Gym', updatedAt: 5 });
    expect(renamePlaylist(playlist(), '   ')).toEqual(playlist());
  });

  it('reads stored rows defensively, deduplicating ids', () => {
    expect(sanitizePlaylist({ id: 'p', name: ' Mix ', itemIds: ['a', 'a', 3] })).toMatchObject({
      id: 'p',
      name: 'Mix',
      itemIds: ['a'],
    });
    expect(sanitizePlaylist({ id: '', name: 'x' })).toBeNull();
    expect(sanitizePlaylist(null)).toBeNull();
  });

  it('describes the track count', () => {
    expect(describePlaylist(playlist({ itemIds: ['a'] }))).toBe('1 track');
    expect(describePlaylist(playlist({ itemIds: ['a', 'b'] }))).toBe('2 tracks');
  });
});
