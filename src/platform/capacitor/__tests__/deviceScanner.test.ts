import { describe, expect, it } from 'vitest';
import { inferGenericMediaKind } from '../deviceScanner';

describe('inferGenericMediaKind', () => {
  it.each(['mkv', 'avi', 'webm', 'm4v'])('classifies .%s video containers with generic MIME', (extension) => {
    expect(inferGenericMediaKind(`clip.${extension}`, 'application/octet-stream')).toBe('video');
  });

  it.each(['flac', 'ogg', 'opus', 'wav'])('classifies .%s audio containers with missing MIME', (extension) => {
    expect(inferGenericMediaKind(`track.${extension}`, '')).toBe('audio');
  });

  it('preserves truly unknown files in Documents and does not override a specific non-media MIME type', () => {
    expect(inferGenericMediaKind('archive.unknown', 'application/octet-stream')).toBeNull();
    expect(inferGenericMediaKind('report.pdf', 'application/octet-stream')).toBeNull();
    expect(inferGenericMediaKind('archive.mkv', 'application/pdf')).toBeNull();
  });

  it('recognizes the generic Matroska MIME without claiming codec support', () => {
    expect(inferGenericMediaKind('movie.mkv', 'application/x-matroska')).toBe('video');
  });
});
