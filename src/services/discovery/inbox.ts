import type { OgItem } from '../../types/OgItem';
import type { DupeGroup } from './duplicates';
import type { HiddenScan } from './hidden';

export interface AttentionEntry {
  source: 'duplicates' | 'hidden' | 'orphan';
  reason: string;
  count: number;
  detail: string;
}

export function buildAttentionInbox(duplicates: DupeGroup[], hidden: HiddenScan, orphans: OgItem[]): AttentionEntry[] {
  return [
    ...duplicates.map((group) => ({
      source: 'duplicates' as const,
      reason: group.reason,
      count: group.items.length,
      detail: group.items.map((item) => item.title).join(', '),
    })),
    {
      source: 'hidden' as const,
      reason: 'hidden-files',
      count: hidden.hidden.length,
      detail: `${hidden.hidden.length} hidden, ${hidden.inaccessible.length} inaccessible`,
    },
    {
      source: 'orphan' as const,
      reason: 'orphaned-downloads',
      count: orphans.length,
      detail: orphans.map((item) => item.title).slice(0, 5).join(', '),
    },
  ];
}
