import type { OgItem } from '../../types/OgItem';

export interface RuleCondition {
  field: 'kind' | 'name' | 'path' | 'tag' | 'extension' | 'mime' | 'size' | 'age';
  op: 'is' | 'contains' | 'matches' | 'before' | 'after' | 'gt' | 'lt';
  value: string;
}

export type RuleAction =
  | { type: 'collect'; collection: string }
  | { type: 'tag'; tag: string }
  | { type: 'review' }
  | { type: 'hide' };

export interface OrganizationRule {
  id: string;
  name: string;
  when: RuleCondition[][];
  then: RuleAction[];
}

export interface PlanEntry {
  item: OgItem;
  ruleId: string;
  ruleName: string;
  actions: RuleAction[];
}

function fieldValue(item: OgItem, field: RuleCondition['field']): string {
  switch (field) {
    case 'kind':
      return item.kind;
    case 'name':
      return item.title;
    case 'path':
      return [item.sourcePath ?? '', String(item.metadata.relativePath ?? ''), String(item.metadata.folderUri ?? '')].join(' ');
    case 'tag':
      return item.tags.join(' ');
    case 'extension':
      return /\.([a-z0-9]+)$/i.exec(item.title)?.[1]?.toLowerCase() ?? '';
    case 'mime':
      return item.mime ?? '';
    case 'size':
    case 'age':
      return '';
  }
}

function matchCondition(item: OgItem, condition: RuleCondition): boolean {
  if (condition.op === 'gt' || condition.op === 'lt') {
    const actual = condition.field === 'size' ? item.size : Date.now() - item.createdAt;
    const target = Number(condition.value);
    return Number.isFinite(target) && (condition.op === 'gt' ? actual > target : actual < target);
  }
  if (condition.op === 'before' || condition.op === 'after') {
    const target = Date.parse(condition.value);
    if (Number.isNaN(target)) return false;
    return condition.op === 'before' ? item.createdAt < target : item.createdAt > target;
  }
  const actual = fieldValue(item, condition.field);
  const needle = condition.value.toLowerCase();
  if (condition.op === 'is') return actual.toLowerCase() === needle;
  if (condition.op === 'contains') return actual.toLowerCase().includes(needle);
  return new RegExp(condition.value, 'i').test(actual);
}

export function matchesRule(item: OgItem, rule: OrganizationRule): boolean {
  return rule.when.some((group) => group.every((condition) => matchCondition(item, condition)));
}

/** First matching rule wins. Planning never mutates the library. */
export function buildOrganizationPlan(items: OgItem[], rules: OrganizationRule[]): PlanEntry[] {
  return items.flatMap((item) => {
    const rule = rules.find((candidate) => matchesRule(item, candidate));
    return rule ? [{ item, ruleId: rule.id, ruleName: rule.name, actions: rule.then }] : [];
  });
}

export function resolveCollection(template: string, now = new Date()): string {
  return template.replace('{year}', String(now.getFullYear())).replace('{month}', String(now.getMonth() + 1).padStart(2, '0'));
}

export const DEFAULT_RULES: OrganizationRule[] = [
  {
    id: 'screenshots-by-month',
    name: 'Screenshots into monthly folders',
    when: [
      [{ field: 'name', op: 'matches', value: 'screenshot|screen shot|screen capture|screen recording' }],
      [{ field: 'path', op: 'contains', value: 'screenshot' }],
    ],
    then: [{ type: 'collect', collection: 'Screenshots/{year}/{month}' }],
  },
  {
    id: 'receipts-to-finance',
    name: 'Receipts and invoices into Finance',
    when: [[{ field: 'name', op: 'matches', value: 'receipt|invoice|payment confirmation' }]],
    then: [{ type: 'collect', collection: 'Finance/{year}' }],
  },
  {
    id: 'downloads-review',
    name: 'Downloads go to review, never auto-deleted',
    when: [[{ field: 'path', op: 'contains', value: 'download' }]],
    then: [{ type: 'review' }],
  },
];
