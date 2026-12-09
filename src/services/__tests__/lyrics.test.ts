import { describe, expect, it, vi } from 'vitest';
import {
  activeLyricLine,
  decodeLyricsBytes,
  looksLikeBinaryText,
  looksLikeScrambledLyrics,
  looksLikeLrc,
  normalizePastedLyrics,
  parseLyrics,
  pseudoTimedLines,
  resolveLyrics,
  toLrc,
  usableLyricsText,
} from '../lyrics';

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

  it('applies the [offset:] tag so a constant drift can be corrected', () => {
    expect(parseLyrics('[offset:+500]\n[00:10.00] one')).toEqual([{ atMs: 9_500, text: 'one' }]);
    expect(parseLyrics('[offset:-500]\n[00:10.00] one')).toEqual([{ atMs: 10_500, text: 'one' }]);
  });

  it('expands repeated timestamps and inline timings', () => {
    expect(parseLyrics('[00:01] one\n[00:02][00:10] chorus')).toEqual([
      { atMs: 1_000, text: 'one' },
      { atMs: 2_000, text: 'chorus' },
      { atMs: 10_000, text: 'chorus' },
    ]);
    expect(parseLyrics('[00:01] one [00:05] two')).toEqual([
      { atMs: 1_000, text: 'one' },
      { atMs: 5_000, text: 'two' },
    ]);
  });

  it('keeps timestamped empty lines as instrumental breaks', () => {
    expect(parseLyrics('[00:05]\n[00:09] voice')).toEqual([
      { atMs: 5_000, text: '' },
      { atMs: 9_000, text: 'voice' },
    ]);
  });

  it('strips enhanced-LRC word timestamps', () => {
    expect(parseLyrics('[00:12.40]<00:12.40>Head <00:13.10>lights')).toEqual([
      { atMs: 12_400, text: 'Head lights' },
    ]);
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
    const lines = normalizePastedLyrics('[00:05] one\n[00:10] two');
    expect(lines).toEqual([
      { atMs: 5_000, text: 'one' },
      { atMs: 10_000, text: 'two' },
    ]);
  });

  it('keeps plain pasted lyrics untimed instead of inventing a spread', () => {
    const lines = normalizePastedLyrics('first\nsecond');
    expect(lines).toEqual([
      { atMs: 0, text: 'first' },
      { atMs: 1, text: 'second' },
    ]);
  });

  it('rejects a binary or mis-decoded paste', () => {
    expect(normalizePastedLyrics('\u0000\u0001\u0002\u0003')).toBeNull();
  });

  it('returns null for empty or whitespace-only paste', () => {
    expect(normalizePastedLyrics('   \n  ')).toBeNull();
    expect(normalizePastedLyrics('')).toBeNull();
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
    // LRCLIB exact (404), LRCLIB search (empty), then the second catalog.
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('not found', { status: 404 }))
      .mockResolvedValueOnce(new Response('[]', { status: 200 }))
      .mockResolvedValueOnce(new Response('{"error":"No lyrics found"}', { status: 404 }));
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

describe('lyric text safety', () => {
  it('decodes BOM-marked UTF-16 lyric files', () => {
    const text = '[00:01]hello';
    const body = Array.from(text).flatMap((char) => [char.charCodeAt(0) & 0xff, (char.charCodeAt(0) >> 8) & 0xff]);
    expect(decodeLyricsBytes(new Uint8Array([0xff, 0xfe, ...body]))).toBe(text);
  });

  it('decodes BOM-less UTF-16LE text with a NUL-heavy probe', () => {
    const text = '[00:01]hi';
    const body = Array.from(text).flatMap((char) => [char.charCodeAt(0) & 0xff, 0]);
    expect(decodeLyricsBytes(new Uint8Array(body))).toBe(text);
  });

  it('detects binary payloads and refuses to use them', () => {
    expect(looksLikeBinaryText('\u0000\u0001junk\u0002\u0003\u0004')).toBe(true);
    expect(usableLyricsText('\u0000\u0000\u0000binary')).toBeNull();
    expect(usableLyricsText('[00:01] fine')).toBe('[00:01] fine');
  });

  it('rejects CJK mojibake instead of showing it as lyrics', () => {
    // “一閃一閃亮晶晶，滿天都是小星星” decoded through GBK — the soup a
    // tester saw in place of the real lyrics.
    const mangled = '涓€闁冧竴闁冧寒鏅舵櫠锛屾豢澶╅兘鏄皬鏄熸槦';
    expect(looksLikeScrambledLyrics(mangled)).toBe(true);
    expect(usableLyricsText(mangled)).toBeNull();
  });

  it('keeps real Chinese and Japanese lyrics', () => {
    const chinese = '月亮代表我的心\n你問我愛你有多深\n我愛你有幾分\n我的情也真\n我的愛也真';
    expect(looksLikeScrambledLyrics(chinese)).toBe(false);
    expect(usableLyricsText(chinese)).toBe(chinese);
    const japanese = '君のことが好きだよ\nずっと一緒にいたい\n今夜の月はきれいだね';
    expect(looksLikeScrambledLyrics(japanese)).toBe(false);
  });

  it('rejects a payload that only mixes scripts by accident', () => {
    const soup = '媽揉剮┐づ崑βξж دא媽揉剮┐づ崑βξж دא媽揉剮┐づ崑';
    expect(looksLikeScrambledLyrics(soup)).toBe(true);
    expect(usableLyricsText(soup)).toBeNull();
  });

  it('round-trips tapped syncing through LRC', () => {
    const lrc = toLrc([
      { atMs: 65_430, text: 'one' },
      { atMs: 3_000, text: 'two' },
    ]);
    expect(lrc).toBe('[00:03.00]two\n[01:05.43]one');
    expect(parseLyrics(lrc)).toEqual([
      { atMs: 3_000, text: 'two' },
      { atMs: 65_430, text: 'one' },
    ]);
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
