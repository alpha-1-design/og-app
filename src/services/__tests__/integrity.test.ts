import { describe, expect, it } from 'vitest';
import type { OgItem } from '../../types/OgItem';
import { inspectBytes, shannonEntropy } from '../integrity';
import { moveToQuarantine, quarantineReasons, QUARANTINE_COLLECTION, restoreFromQuarantine } from '../quarantine';

const pdf = (trailer: boolean, extra?: Uint8Array) => {
  const head = new TextEncoder().encode('%PDF-1.4\n% body\n');
  const tail = trailer ? new TextEncoder().encode('%%EOF\n') : new Uint8Array();
  return new Uint8Array([...head, ...tail, ...(extra ?? [])]);
};

const item = (overrides: Partial<OgItem> = {}): OgItem => ({
  id: 'doc-1',
  kind: 'document',
  title: 'paper.pdf',
  mime: 'application/pdf',
  size: 20,
  blobKey: null,
  sourceDevice: 'local',
  createdAt: 1,
  modifiedAt: 2,
  tags: [],
  collections: [],
  flags: { pinned: false, hidden: false, vault: false },
  metadata: {},
  ...overrides,
});

describe('inspectBytes', () => {
  it('passes a well-formed PDF', () => {
    const report = inspectBytes(pdf(true), item());
    expect(report.status).toBe('ok');
    expect(report.checks.every((check) => check.passed)).toBe(true);
  });

  it('flags a PDF missing its trailer as corrupt', () => {
    const report = inspectBytes(pdf(false), item());
    expect(report.status).toBe('corrupt');
  });

  it('reports bytes appended after %%EOF', () => {
    const extra = new Uint8Array(200).fill(65);
    const report = inspectBytes(pdf(true, extra), item());
    expect(report.trailingBytes).toBe(201);
    expect(report.status).toBe('suspicious');
  });

  it('flags high entropy blobs as suspicious, not corrupt', () => {
    const random = new Uint8Array(8192);
    for (let index = 0; index < random.length; index += 1) random[index] = Math.floor(Math.random() * 256);
    const withHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, ...random]);
    const report = inspectBytes(withHeader, item({ kind: 'image', title: 'noise.png' }));
    expect(report.status).toBe('suspicious');
  });

  it('is corrupt for zero-byte files regardless of header checks', () => {
    expect(inspectBytes(new Uint8Array(), item()).status).toBe('corrupt');
  });

  it('collects printable strings from the byte stream', () => {
    const report = inspectBytes(pdf(true), item());
    expect(report.strings.some((value) => value.includes('body'))).toBe(true);
  });
});

describe('shannonEntropy', () => {
  it('is near zero for constant data and near one for uniform noise', () => {
    expect(shannonEntropy(new Uint8Array(1000).fill(7))).toBeLessThan(0.01);
    const random = new Uint8Array(4096);
    for (let index = 0; index < random.length; index += 1) random[index] = (index * 37 + 11) % 256;
    expect(shannonEntropy(random)).toBeGreaterThan(0.8);
  });
});

describe('quarantineReasons', () => {
  it('flags risky executable types without touching the item', () => {
    expect(quarantineReasons(item({ title: 'setup.exe' }))).toContain('executable-type:exe');
  });

  it('flags double extensions', () => {
    expect(quarantineReasons(item({ title: 'invoice.pdf.exe' }))).toContain('double-extension');
  });

  it('combines report findings with filename heuristics', () => {
    const report = inspectBytes(pdf(false), item());
    expect(quarantineReasons(item(), report)).toContain('corrupt-file');
  });

  it('moves and restores via the Quarantine collection, never deleting', () => {
    const moved = moveToQuarantine(item());
    expect(moved.collections).toContain(QUARANTINE_COLLECTION);
    expect(restoreFromQuarantine(moved).collections).not.toContain(QUARANTINE_COLLECTION);
    expect(moved.id).toBe(item().id);
  });
});