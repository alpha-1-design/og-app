import { describe, expect, it } from 'vitest';
import { inferGenericMedia, isArchiveName, mediaMimeByExtension } from '../deviceScanner';

describe('isArchiveName', () => {
  it('recognises common archive extensions but not ordinary documents', () => {
    for (const name of ['og-debug-main.zip', 'backup.rar', 'bundle.7z', 'notes.tar.gz']) {
      expect(isArchiveName(name)).toBe(true);
    }
    expect(isArchiveName('report.pdf')).toBe(false);
    expect(isArchiveName('profile.db')).toBe(false);
  });
});

describe('inferGenericMedia', () => {
  it.each(['mkv', 'avi', 'webm', 'm4v', 'wmv', 'flv', 'ts', 'ogv'])('classifies .%s video containers with generic MIME', (extension) => {
    expect(inferGenericMedia(`clip.${extension}`, 'application/octet-stream')?.kind).toBe('video');
  });

  it.each(['flac', 'ogg', 'opus', 'wav', 'ape', 'wma', 'mka', 'wv', 'm4b'])('classifies .%s audio containers with missing MIME', (extension) => {
    expect(inferGenericMedia(`track.${extension}`, '')?.kind).toBe('audio');
  });

  it.each(['heic', 'heif', 'avif', 'tiff', 'bmp', 'dng'])('classifies .%s images other apps refuse', (extension) => {
    expect(inferGenericMedia(`scan.${extension}`, 'application/octet-stream')?.kind).toBe('image');
  });

  it('names the real MIME so preview requests carry a decodable candidate', () => {
    expect(inferGenericMedia('movie.mkv', 'application/octet-stream')).toEqual({ kind: 'video', mime: 'video/x-matroska' });
    expect(inferGenericMedia('scan.tiff', '')).toEqual({ kind: 'image', mime: 'image/tiff' });
    expect(inferGenericMedia('song.ape', 'application/octet-stream')).toEqual({ kind: 'audio', mime: 'audio/x-ape' });
    expect(mediaMimeByExtension['.heic']).toBe('image/heic');
    expect(mediaMimeByExtension['.mp4']).toBe('video/mp4');
  });

  it('preserves truly unknown files in Documents and does not override a specific non-media MIME type', () => {
    expect(inferGenericMedia('archive.unknown', 'application/octet-stream')).toBeNull();
    expect(inferGenericMedia('report.pdf', 'application/octet-stream')).toBeNull();
    expect(inferGenericMedia('archive.mkv', 'application/pdf')).toBeNull();
    expect(inferGenericMedia('.hidden', 'application/octet-stream')).toBeNull();
  });

  it('recognizes the generic Matroska MIME without claiming codec support', () => {
    expect(inferGenericMedia('movie.mkv', 'application/x-matroska')?.kind).toBe('video');
  });
});
