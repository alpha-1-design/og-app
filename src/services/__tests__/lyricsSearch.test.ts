import { describe, expect, it } from 'vitest';
import { lyricsOvhEndpoint, lyricsResultText, lyricsSearchEndpoint, lyricsSearchQuery, parseLyricsResults, parseOvhLyrics } from '../lyricsSearch';

describe('lyrics search', () => {
  it('queries LRCLIB with the title and artist', () => {
    expect(new URL(lyricsSearchEndpoint('Clocks Coldplay')).searchParams.get('q')).toBe('Clocks Coldplay');
    expect(lyricsSearchQuery('Clocks', 'Coldplay')).toBe('Clocks Coldplay');
  });

  it('keeps timed entries ahead of plain ones and drops empty records', () => {
    const results = parseLyricsResults([
      { id: 3, trackName: 'Clocks', artistName: 'Coldplay', duration: 242, syncedLyrics: '[00:10.00]Lights go out', plainLyrics: 'Lights go out' },
      { id: 4, trackName: 'Clocks (Instrumental)', artistName: 'Coldplay', instrumental: true },
      { id: 5, trackName: 'Clocks', artistName: 'Coldplay', plainLyrics: 'Plain words only' },
      null,
    ]);
    expect(results).toHaveLength(2);
    expect(results[0].synced).toContain('[00:10.00]');
    expect(results[0].durationMs).toBe(242_000);
    expect(results[1].synced).toBeNull();
    expect(lyricsResultText(results[1])).toBe('Plain words only');
  });

  it('returns nothing for a non-list payload', () => {
    expect(parseLyricsResults({ message: 'nope' })).toEqual([]);
  });

  it('tags results with the catalog they came from', () => {
    const [result] = parseLyricsResults([{ id: 1, trackName: 'Clocks', plainLyrics: 'Lights go out' }], 'lyrics.ovh');
    expect(result.provider).toBe('lyrics.ovh');
  });

  it('builds the lyrics.ovh path and rejects its empty answers', () => {
    expect(lyricsOvhEndpoint('Until I Found You', 'Stephen Sanchez'))
      .toBe('https://api.lyrics.ovh/v1/Stephen%20Sanchez/Until%20I%20Found%20You');
    expect(parseOvhLyrics({ lyrics: 'Georgia, wrap me up in all your arms\nI want you in my arms' }))
      .toContain('Georgia');
    expect(parseOvhLyrics({ lyrics: 'Sorry, we do not have lyrics for this song' })).toBeNull();
    expect(parseOvhLyrics({ error: 'not found' })).toBeNull();
  });
});
