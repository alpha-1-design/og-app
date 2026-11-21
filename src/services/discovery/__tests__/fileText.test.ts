import { describe, expect, it } from 'vitest';
import type { OgItem } from '../../../types/OgItem';
import { isTextFile } from '../../../modules/files/fileText';

function item(title: string, mime: string): OgItem {
  return {
    id: title,
    kind: 'document',
    title,
    mime,
    size: 1,
    blobKey: null,
    sourceDevice: 'android',
    createdAt: 0,
    modifiedAt: 0,
    tags: [],
    collections: [],
    flags: { pinned: false, hidden: false, vault: false },
    metadata: {},
  };
}

describe('isTextFile', () => {
  it('recognizes text mimes', () => {
    expect(isTextFile(item('untitled', 'text/plain'))).toBe(true);
    expect(isTextFile(item('data', 'application/json'))).toBe(true);
    expect(isTextFile(item('feed', 'application/xml'))).toBe(true);
  });

  it('recognizes text extensions when the provider says octet-stream', () => {
    expect(isTextFile(item('notes.md', 'application/octet-stream'))).toBe(true);
    expect(isTextFile(item('main.ts', ''))).toBe(true);
    expect(isTextFile(item('page.html', 'application/octet-stream'))).toBe(true);
  });

  it('leaves binary documents to other apps', () => {
    expect(isTextFile(item('book.pdf', 'application/pdf'))).toBe(false);
    expect(isTextFile(item('report.docx', 'application/octet-stream'))).toBe(false);
    expect(isTextFile(item('archive.zip', 'application/zip'))).toBe(false);
  });
});
