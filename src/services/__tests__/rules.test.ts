import { describe, expect, it } from 'vitest';
import type { OgItem } from '../../types/OgItem';
import { buildOrganizationPlan, DEFAULT_RULES, resolveCollection } from '../discovery/rules';

function item(id: string, overrides: Partial<OgItem> = {}): OgItem {
  return {
    id,
    kind: 'image',
    title: id,
    mime: 'image/png',
    size: 100,
    blobKey: null,
    sourcePath: '/storage/Pictures',
    sourceDevice: 'test',
    createdAt: new Date('2026-02-10').getTime(),
    modifiedAt: 0,
    tags: [],
    collections: [],
    flags: { pinned: false, hidden: false, vault: false },
    metadata: {},
    ...overrides,
  };
}

describe('organization rules', () => {
  it('routes screenshots into monthly collections', () => {
    const [entry] = buildOrganizationPlan([item('Screenshot 2026-02-10.png')], DEFAULT_RULES);
    expect(entry?.actions).toEqual([{ type: 'collect', collection: 'Screenshots/{year}/{month}' }]);
  });

  it('routes receipts into Finance and downloads to review', () => {
    const plan = buildOrganizationPlan(
      [item('receipt-01.pdf'), item('invoice-acme.pdf'), item('random.zip', { sourcePath: '/storage/Download' })],
      DEFAULT_RULES,
    );
    expect(plan.find((entry) => entry.item.title.startsWith('receipt'))?.actions[0]).toMatchObject({ collection: 'Finance/{year}' });
    expect(plan.find((entry) => entry.item.title === 'invoice-acme.pdf')?.actions[0]).toMatchObject({ collection: 'Finance/{year}' });
    expect(plan.find((entry) => entry.item.title === 'random.zip')?.actions[0]).toEqual({ type: 'review' });
  });

  it('expands collection templates against a date', () => {
    expect(resolveCollection('Screenshots/{year}/{month}', new Date('2026-02-10'))).toBe('Screenshots/2026/02');
  });

  it('supports date conditions without mutating anything', () => {
    const rules = [
      {
        id: 'old',
        name: 'Old items',
        when: [[{ field: 'kind' as const, op: 'is' as const, value: 'image' }], [{ field: 'name' as const, op: 'before' as const, value: '2026-03-01' }]],
        then: [{ type: 'tag' as const, tag: 'older' }],
      },
    ];
    const target = item('photo.png');
    const snapshot = structuredClone(target);
    const plan = buildOrganizationPlan([target], rules);
    expect(plan).toHaveLength(1);
    expect(target).toEqual(snapshot);
  });
});
