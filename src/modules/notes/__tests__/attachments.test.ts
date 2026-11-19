import { describe, expect, it } from 'vitest';
import {
  ATTACHMENT_LIMIT_REACHED,
  ATTACHMENT_TOO_LARGE,
  MAX_ATTACHMENTS,
  MAX_ATTACHMENT_BYTES,
  addAttachment,
  attachmentDataBytes,
  makeAttachment,
  normalizeAttachments,
  type Attachment,
} from '../attachments';

const image = (id: string): Attachment => ({
  id,
  kind: 'image',
  mime: 'image/png',
  dataUrl: `data:image/png;base64,${id}`,
  createdAt: 1,
});

describe('normalizeAttachments', () => {
  it('returns an empty list for malformed storage', () => {
    expect(normalizeAttachments(undefined)).toEqual([]);
    expect(normalizeAttachments('nope')).toEqual([]);
    expect(normalizeAttachments({ id: 'x' })).toEqual([]);
  });

  it('keeps valid attachments and drops malformed entries', () => {
    const audio = makeAttachment('audio', 'audio/webm', 'data:audio/webm;base64,abc', 2);
    const value = [
      image('one'),
      { id: 'bad-kind', kind: 'video', mime: 'video/mp4', dataUrl: 'data:', createdAt: 1 },
      { id: 'no-url', kind: 'image', mime: 'image/png', createdAt: 1 },
      null,
      audio,
    ];
    expect(normalizeAttachments(value)).toEqual([image('one'), audio]);
  });

  it('caps stored attachments at the per-note limit', () => {
    const stored = Array.from({ length: MAX_ATTACHMENTS + 3 }, (_, index) => image(`${index}`));
    expect(normalizeAttachments(stored)).toHaveLength(MAX_ATTACHMENTS);
  });
});

describe('addAttachment', () => {
  it('appends a valid attachment', () => {
    const first = image('one');
    const result = addAttachment([first], image('two'));
    expect(result.error).toBeNull();
    expect(result.attachments).toEqual([first, image('two')]);
  });

  it('counts decoded bytes for base64 and percent-encoded data URLs', () => {
    expect(attachmentDataBytes('data:image/png;base64,YWJj')).toBe(3);
    expect(attachmentDataBytes('data:text/plain,a%20b')).toBe(3);
    expect(attachmentDataBytes('data:text/plain,%E0%A4%A')).toBe(Number.POSITIVE_INFINITY);
  });

  it('rejects an oversized data URL without changing the note', () => {
    const current = [image('one')];
    const huge = { ...image('huge'), dataUrl: `data:image/png;base64,${'A'.repeat(Math.ceil((MAX_ATTACHMENT_BYTES + 1) * 4 / 3))}` };
    const result = addAttachment(current, huge);
    expect(result.error).toBe(ATTACHMENT_TOO_LARGE);
    expect(result.attachments).toBe(current);
  });

  it('accepts a data URL exactly at the byte limit', () => {
    const bytes = new Uint8Array(MAX_ATTACHMENT_BYTES);
    const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');
    const atLimit = { ...image('limit'), dataUrl: `data:image/png;base64,${btoa(binary)}` };
    expect(attachmentDataBytes(atLimit.dataUrl)).toBe(MAX_ATTACHMENT_BYTES);
    expect(addAttachment([], atLimit).error).toBeNull();
  });

  it('rejects a thirteenth attachment', () => {
    const current = Array.from({ length: MAX_ATTACHMENTS }, (_, index) => image(`${index}`));
    const result = addAttachment(current, image('extra'));
    expect(result.error).toBe(ATTACHMENT_LIMIT_REACHED);
    expect(result.attachments).toBe(current);
  });
});

describe('makeAttachment', () => {
  it('fills id, kind, mime, data URL and timestamp', () => {
    const attachment = makeAttachment('audio', 'audio/webm', 'data:audio/webm;base64,abc', 42);
    expect(attachment).toMatchObject({
      kind: 'audio',
      mime: 'audio/webm',
      dataUrl: 'data:audio/webm;base64,abc',
      createdAt: 42,
    });
    expect(attachment.id).toBeTruthy();
  });
});
