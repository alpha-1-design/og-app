import { describe, expect, it } from 'vitest';
import {
  codeMatches,
  createPairingCode,
  createSessionToken,
  describeOffer,
  discoveryPhase,
  DISCOVERY_TIMEOUT_MS,
  formatBytes,
  formatSpeed,
  frameHeader,
  MAX_FRAME_HEADER_BYTES,
  nearbyBlockReason,
  normalizeCode,
  progressFraction,
  progressPercent,
  readFrameHeader,
  uniqueFileName,
} from '../protocol';

describe('pairing code', () => {
  it('always gives six digits', () => {
    expect(createPairingCode(() => 0)).toBe('000000');
    expect(createPairingCode(() => 0.999999)).toBe('999999');
    expect(createPairingCode(() => 0.42)).toBe('420000');
    expect(createPairingCode(() => 1)).toBe('000000');
  });

  it('keeps only the first six digits of typed input', () => {
    expect(normalizeCode('12-34 56 78')).toBe('123456');
    expect(normalizeCode('abc123')).toBe('123');
  });

  it('needs a complete match', () => {
    expect(codeMatches('123456', '123456')).toBe(true);
    expect(codeMatches('12345', '123456')).toBe(false);
    expect(codeMatches('123457', '123456')).toBe(false);
    expect(codeMatches('', '')).toBe(false);
  });
});

describe('session token', () => {
  it('is long, hex and different each time', () => {
    let seed = 0.1;
    const next = () => {
      seed = (seed * 7919) % 1;
      return seed;
    };
    const first = createSessionToken(next);
    const second = createSessionToken(next);
    expect(first).toMatch(/^[0-9a-f]{32}$/);
    expect(first).not.toBe(second);
  });
});

describe('frameHeader and readFrameHeader', () => {
  it('round-trips a payload', () => {
    const frame = frameHeader({ hello: 'world', count: 2 });
    const read = readFrameHeader(frame);
    expect(read).toEqual({ kind: 'frame', value: { hello: 'world', count: 2 }, byteLength: frame.byteLength });
  });

  it('writes the length big-endian, before the JSON', () => {
    const frame = frameHeader({ a: 1 });
    const length = new DataView(frame.buffer).getUint32(0, false);
    expect(length).toBe(frame.byteLength - 4);
    expect(new TextDecoder().decode(frame.subarray(4))).toBe('{"a":1}');
  });

  it('asks for more data when the frame is split', () => {
    const frame = frameHeader({ name: 'a-much-longer-name' });
    expect(readFrameHeader(frame.subarray(0, 2)).kind).toBe('incomplete');
    expect(readFrameHeader(frame.subarray(0, frame.byteLength - 1)).kind).toBe('incomplete');
  });

  it('ignores extra bytes that belong to the file body', () => {
    const frame = frameHeader({ name: 'photo.jpg' });
    const withBody = new Uint8Array(frame.byteLength + 10);
    withBody.set(frame, 0);
    const read = readFrameHeader(withBody);
    expect(read.kind).toBe('frame');
    if (read.kind !== 'frame') return;
    expect(read.byteLength).toBe(frame.byteLength);
    expect(read.value).toEqual({ name: 'photo.jpg' });
  });

  it('rejects hostile or broken frames', () => {
    const big = new Uint8Array(4);
    new DataView(big.buffer).setUint32(0, MAX_FRAME_HEADER_BYTES + 1, false);
    expect(readFrameHeader(big)).toEqual({ kind: 'invalid', reason: 'frame too large' });

    const empty = new Uint8Array([0, 0, 0, 0]);
    expect(readFrameHeader(empty)).toEqual({ kind: 'invalid', reason: 'empty frame' });

    const badJson = new Uint8Array([0, 0, 0, 3, 0x7b, 0x7b, 0x7b]);
    expect(readFrameHeader(badJson)).toEqual({ kind: 'invalid', reason: 'frame is not JSON' });
  });

  it('renders a non-UTF-8 body as invalid', () => {
    const frame = new Uint8Array([0, 0, 0, 1, 0xff]);
    expect(readFrameHeader(frame)).toEqual({ kind: 'invalid', reason: 'frame is not UTF-8' });
  });

  it('refuses to send an empty or oversized frame', () => {
    expect(() => frameHeader({ big: 'x'.repeat(MAX_FRAME_HEADER_BYTES) })).toThrow(/too large/);
    const frame = frameHeader('ok');
    expect(frame.byteLength).toBeGreaterThan(4);
  });
});

describe('progress', () => {
  it('clamps to a real fraction', () => {
    expect(progressFraction(0, 100)).toBe(0);
    expect(progressFraction(50, 100)).toBe(0.5);
    expect(progressFraction(200, 100)).toBe(1);
    expect(progressFraction(10, 0)).toBe(0);
    expect(progressFraction(Number.NaN, 100)).toBe(0);
  });

  it('rounds to whole percent', () => {
    expect(progressPercent(1, 3)).toBe(33);
    expect(progressPercent(0, 0)).toBe(0);
  });
});

describe('formatSpeed', () => {
  it('uses readable units', () => {
    expect(formatSpeed(0, 1000)).toBe('0 B/s');
    expect(formatSpeed(512, 1000)).toBe('512 B/s');
    expect(formatSpeed(1024 * 1024, 1000)).toBe('1.0 MB/s');
    expect(formatSpeed(20 * 1024 * 1024, 1000)).toBe('20 MB/s');
    expect(formatSpeed(100, 0)).toBe('0 B/s');
  });
});

describe('discoveryPhase', () => {
  it('finds, searches, then admits isolation', () => {
    expect(discoveryPhase(1, 0)).toBe('found');
    expect(discoveryPhase(0, 0)).toBe('searching');
    expect(discoveryPhase(0, DISCOVERY_TIMEOUT_MS)).toBe('isolated');
    expect(discoveryPhase(0, 2_000, 1_000)).toBe('isolated');
  });
});

describe('uniqueFileName', () => {
  it('never overwrites an existing name', () => {
    const taken = new Set(['photo.jpg', 'photo (2).jpg']);
    expect(uniqueFileName('photo.jpg', taken)).toBe('photo (3).jpg');
    expect(uniqueFileName('clip.mp4', taken)).toBe('clip.mp4');
    expect(uniqueFileName('README', new Set(['readme']))).toBe('README (2)');
  });

  it('treats names case-insensitively and repairs empty ones', () => {
    expect(uniqueFileName('Photo.JPG', new Set(['photo.jpg']))).toBe('Photo (2).JPG');
    expect(uniqueFileName('   ', new Set())).toBe('Received file');
  });
});

describe('offer summary', () => {
  it('counts files and sizes', () => {
    expect(describeOffer({ senderName: 'Pixel', files: [{ name: 'a', size: 1 }], totalBytes: 2048 })).toBe(
      '1 file · 2.0 KB',
    );
    expect(
      describeOffer({
        senderName: 'Pixel',
        files: [{ name: 'a', size: 1 }, { name: 'b', size: 2 }],
        totalBytes: 3 * 1024 * 1024,
      }),
    ).toBe('2 files · 3.0 MB');
  });

  it('formats bytes without a floating point stub', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(999)).toBe('999 B');
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(10 * 1024 * 1024 * 1024)).toBe('10 GB');
  });
});

describe('nearbyBlockReason', () => {
  it('keeps vault contents on the device', () => {
    expect(nearbyBlockReason(true)).toMatch(/vault/i);
    expect(nearbyBlockReason(false)).toBeNull();
  });
});
