import { describe, expect, it, vi } from 'vitest';
import { activeLyricLine, looksLikeLrc, normalizePastedLyrics, parseLyrics, pseudoTimedLines, resolveLyrics } from '../lyrics';

describe('parseLyrics', () => {
  it('parses LRC timestamps into timed lines', () => {
    const lines = parseLyrics('[00:01.50] first\n[01:02] second\n[03:04.056] third');
    expect(lines).toEqual([
      { atMs: 1_500, text: 'first' },
      { atMs: 62_000, text: 'second' },
      { atMs: 184_056, text: 'third' },
    ]);
  });

  it('skips untagged header lines', () => {
    const lines = parseLyrics('[ti:Song]\n[ar:Artist]\n[00:10] line');
    expect(lines).toEqual([{ atMs: 10_000, text: 'line' }]);
  });
});

describe('looksLikeLrc', () => {
  it('detects timestamped text', () => {
    expect(looksLikeLrc('[00:12.34] hello')).toBe(true);
    expect(looksLikeLrc('just plain lines\nsecond line')).toBe(false);
  });
});

describe('pseudoTimedLines', () => {
  it('spreads plain lyrics across the track duration in order', () => {
    const lines = pseudoTimedLines('a\nb\nc', 100_000);
    expect(lines.map((line) => line.text)).toEqual(['a', 'b', 'c']);
    expect(lines[0].atMs).toBeLessThan(lines[1].atMs);
    expect(lines[1].atMs).toBeLessThan(lines[2].atMs);
    expect(lines[2].atMs).toBeLessThan(100_000);
  });

  it('still produces lines when the duration is unknown', () => {
    expect(pseudoTimedLines('a\nb', 0)).toHaveLength(2);
  });
});

describe('normalizePastedLyrics', () => {
  it('keeps LRC timing for pasted synced lyrics', () => {
    const lines = normalizePastedLyrics('[00:05] one\n[00:10] two', 90_000);
    expect(lines).toEqual([
      { atMs: 5_000, text: 'one' },
      { atMs: 10_000, text: 'two' },
    ]);
  });

  it('spreads plain pasted lyrics across the track', () => {
    const lines = normalizePastedLyrics('first\nsecond', 100_000);
    expect(lines).toEqual([
      { atMs: 0, text: 'first' },
      { atMs: 46_000, text: 'second' },
    ]);
  });

  it('returns null for empty or whitespace-only paste', () => {
    expect(normalizePastedLyrics('   \n  ', 90_000)).toBeNull();
    expect(normalizePastedLyrics('', 90_000)).toBeNull();
  });
});

describe('resolveLyrics', () => {
  it('returns stored lyrics without touching other sources', async () => {
    const readEmbedded = vi.fn(async () => 'embedded');
    const resolved = await resolveLyrics({ uri: 'u', title: 't', artist: 'a', durationMs: 0, stored: '[00:01] cached', readEmbedded });
    expect(resolved).toEqual({ text: '[00:01] cached', source: 'stored' });
    expect(readEmbedded).not.toHaveBeenCalled();
  });

  it('prefers embedded tags over the online lookup', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network off'));
    const resolved = await resolveLyrics({
      uri: 'u',
      title: 't',
      artist: 'a',
      durationMs: 0,
      stored: null,
      readEmbedded: async () => '[00:05] tagged',
    });
    expect(resolved).toEqual({ text: '[00:05] tagged', source: 'embedded' });
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('falls back to the online lookup when nothing is on the file', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ syncedLyrics: '[00:02] online line' }), { status: 200 }));
    const resolved = await resolveLyrics({ uri: 'u', title: 'Track', artist: 'Artist', durationMs: 90_000, stored: null });
    expect(resolved).toEqual({ text: '[00:02] online line', source: 'online' });
    expect(fetchSpy.mock.calls[0]?.[0]).toContain('track_name=Track');
    expect(fetchSpy.mock.calls[0]?.[0]).toContain('duration=90');
    fetchSpy.mockRestore();
  });

  it('returns null when every source is empty', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('not found', { status: 404 }))
      .mockResolvedValueOnce(new Response('[]', { status: 200 }));
    const resolved = await resolveLyrics({
      uri: 'u',
      title: 't',
      artist: 'a',
      durationMs: 0,
      stored: null,
      readEmbedded: async () => null,
      readSidecar: async () => '  ',
    });
    expect(resolved).toBeNull();
    fetchSpy.mockRestore();
  });
});

describe('activeLyricLine', () => {
  it('finds the last line that has started', () => {
    const lines = parseLyrics('[00:05] one\n[00:10] two\n[00:20] three');
    expect(activeLyricLine(lines, 4_000)).toBe(-1);
    expect(activeLyricLine(lines, 5_000)).toBe(0);
    expect(activeLyricLine(lines, 9_999)).toBe(0);
    expect(activeLyricLine(lines, 999_000)).toBe(2);
  });
});
