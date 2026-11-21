import { describe, expect, it } from 'vitest';
import { isVoiceNote } from '../voiceNotes';
import type { OgItem } from '../../types/OgItem';

function item(title: string, path = '', kind: OgItem['kind'] = 'audio'): OgItem {
  return {
    id: title,
    kind,
    title,
    mime: 'audio/opus',
    size: 1024,
    blobKey: null,
    sourceDevice: 'phone',
    createdAt: 0,
    modifiedAt: 0,
    tags: [],
    collections: [],
    flags: { pinned: false, hidden: false, vault: false },
    metadata: path ? { relativePath: path } : {},
    ...(path ? { sourcePath: path } : {}),
  };
}

describe('isVoiceNote', () => {
  it('recognises chat PTT recordings', () => {
    expect(isVoiceNote(item('PTT-20261121-1044-12'))).toBe(true);
    expect(isVoiceNote(item('Voice 1', 'content://media/external/audio/WhatsApp/Audio/PTT-20261121.opus'))).toBe(true);
    expect(isVoiceNote(item('Voice 2', 'content://media/external/audio/Telegram/Audio/2026.opus'))).toBe(true);
  });

  it('keeps ordinary music in the Songs list', () => {
    expect(isVoiceNote(item('Blue in Green', 'content://media/external/audio/Music/flac/blue.flac'))).toBe(false);
    expect(isVoiceNote(item('Podcast episode', 'content://media/external/audio/Podcasts/ep.m4a'))).toBe(false);
    expect(isVoiceNote(item('PTT-20261121.opus', 'content://media/external/audio/Music/PTT-20261121.opus', 'document'))).toBe(false);
  });
});
