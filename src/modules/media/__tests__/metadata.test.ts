import { describe, expect, it } from 'vitest';
import type { OgItem } from '../../../types/OgItem';
import { formatMediaTimestamp, mediaProvenance, mediaSource } from '../metadata';

const ADDED = Date.UTC(2026, 0, 2, 18, 42);

function makeItem(metadata: Record<string, unknown> = {}, sourceDevice = 'local', createdAt = ADDED): OgItem {
  return {
    id: `item-${Math.random()}`,
    kind: 'audio',
    title: 'Fixture',
    mime: 'audio/mpeg',
    size: 1024,
    blobKey: null,
    sourceDevice,
    createdAt,
    modifiedAt: createdAt,
    tags: [],
    collections: [],
    flags: { pinned: false, hidden: false, vault: false },
    metadata,
  };
}

describe('media provenance', () => {
  it('prefers an explicit download source', () => {
    expect(mediaSource(makeItem({ downloadedFrom: 'Fixture library', relativePath: 'Download/song.mp3' })))
      .toBe('Fixture library');
  });

  it('derives a friendly source from a chat folder', () => {
    expect(mediaSource(makeItem({ relativePath: 'WhatsApp/Media/Audio/song.opus' })))
      .toBe('WhatsApp · Media / Audio');
  });

  it('falls back to the device label', () => {
    expect(mediaSource(makeItem({}, 'android'))).toBe('This device');
    expect(mediaSource(makeItem({}, 'local'))).toBe('Added locally');
  });

  it('includes a clock time, not just a day', () => {
    const formatted = formatMediaTimestamp(ADDED);
    expect(formatted).toBeDefined();
    expect(formatted).toContain('2026');
    expect(formatted).toMatch(/\d{1,2}:\d{2}/);
  });

  it('composes a compact source and added line', () => {
    expect(mediaProvenance(makeItem({ downloadedFrom: 'Fixture library' })))
      .toContain('Fixture library · ');
  });

  it('returns nothing for invalid timestamps', () => {
    expect(formatMediaTimestamp(0)).toBeUndefined();
    expect(formatMediaTimestamp('not-a-date')).toBeUndefined();
  });
});
