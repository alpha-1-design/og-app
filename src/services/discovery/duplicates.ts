import type { OgItem } from '../../types/OgItem';

export interface DupeGroup {
  tier: 0;
  reason: 'identical-sha256';
  items: PhotoItem[];
  sha256: string;
}

type PhotoItem = OgItem & { kind: 'image' };

const SHA256_PATTERN = /^[a-f\d]{64}$/i;

export function groupDuplicates(items: OgItem[], includeHidden = false): DupeGroup[] {
  const groups = new Map<string, PhotoItem[]>();
  const photos = items.filter((item): item is PhotoItem =>
    item.kind === 'image' && !item.flags.vault && (includeHidden || !item.flags.hidden));
  for (const item of photos) {
    const hash = item.metadata.sha256;
    if (typeof hash !== 'string' || !SHA256_PATTERN.test(hash)) continue;
    const key = hash.toLowerCase();
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }

  return [...groups.entries()]
    .filter(([, matches]) => matches.length > 1)
    .map(([sha256, matches]) => ({ tier: 0, reason: 'identical-sha256', items: matches, sha256 }));
}
