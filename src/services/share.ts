import type { OgItem } from '../types/OgItem';
import { bodyOf } from '../modules/notes/notesUtils';

export type ShareResult = 'shared' | 'copied' | 'unavailable';

export function shareTextFor(item: OgItem): string {
  return item.kind === 'note' ? `${item.title}\n\n${bodyOf(item)}` : item.title;
}

export async function shareItem(item: OgItem): Promise<ShareResult> {
  const text = shareTextFor(item);

  if (typeof navigator !== 'undefined' && 'share' in navigator) {
    try {
      await navigator.share({ title: item.title, text });
      return 'shared';
    } catch (error) {
      if ((error as Error).name === 'AbortError') return 'unavailable';
    }
  }

  try {
    await navigator.clipboard.writeText(text);
    return 'copied';
  } catch {
    return 'unavailable';
  }
}
