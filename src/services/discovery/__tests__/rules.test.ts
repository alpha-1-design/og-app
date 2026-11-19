import { describe, expect, it } from 'vitest';
import type { OgItem } from '../../../types/OgItem';
import { matchesRule, type OrganizationRule, type RuleCondition } from '../rules';

const item = (overrides: Partial<OgItem> = {}): OgItem => ({
  id: 'doc-1',
  kind: 'document',
  title: 'Thesis final.pdf',
  mime: 'application/pdf',
  size: 2048,
  blobKey: null,
  sourceDevice: 'local',
  createdAt: Date.now() - 7 * 24 * 60 * 60 * 1000,
  modifiedAt: Date.now(),
  tags: ['research'],
  collections: [],
  flags: { pinned: false, hidden: false, vault: false },
  metadata: {},
  ...overrides,
});

const rule = (condition: RuleCondition): OrganizationRule => ({
  id: condition.field + condition.op,
  name: 'test rule',
  when: [[condition]],
  then: [],
});

describe('matchesRule with document fields', () => {
  it('matches file extensions case-insensitively', () => {
    expect(matchesRule(item(), rule({ field: 'extension', op: 'is', value: 'pdf' }))).toBe(true);
    expect(matchesRule(item({ title: 'photo.jpg' }), rule({ field: 'extension', op: 'is', value: 'pdf' }))).toBe(false);
  });

  it('compares size thresholds in bytes', () => {
    const big = rule({ field: 'size', op: 'gt', value: '1000' });
    expect(matchesRule(item(), big)).toBe(true);
    expect(matchesRule(item({ size: 10 }), big)).toBe(false);
  });

  it('matches age windows in milliseconds', () => {
    const recent = rule({ field: 'age', op: 'lt', value: '86400000' });
    expect(matchesRule(item(), recent)).toBe(false);
    expect(matchesRule(item({ createdAt: Date.now() - 1000 }), recent)).toBe(true);
  });

  it('matches Downloads using indexed relative-folder metadata without relying on opaque content URIs', () => {
    const download = item({ sourcePath: 'content://provider/document/123', metadata: { relativePath: 'Download/Invoices' } });
    expect(matchesRule(download, rule({ field: 'path', op: 'contains', value: 'download' }))).toBe(true);
    expect(matchesRule(item(), rule({ field: 'path', op: 'contains', value: 'download' }))).toBe(false);
  });

  it('ignores non-numeric values for threshold operators', () => {
    expect(matchesRule(item(), rule({ field: 'size', op: 'gt', value: 'lots' }))).toBe(false);
  });
});