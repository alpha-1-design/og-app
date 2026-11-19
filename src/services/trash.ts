import type { OgItem } from '../types/OgItem';

/** OG's reversible library trash; it never deletes the original device file. */
export const OG_TRASH_COLLECTION = 'OG Trash';

export function isOgTrashed(item: OgItem): boolean {
  return item.collections.includes(OG_TRASH_COLLECTION);
}

export function moveToOgTrash(item: OgItem): OgItem {
  return isOgTrashed(item) ? item : { ...item, collections: [...item.collections, OG_TRASH_COLLECTION] };
}

export function restoreFromOgTrash(item: OgItem): OgItem {
  return { ...item, collections: item.collections.filter((collection) => collection !== OG_TRASH_COLLECTION) };
}
