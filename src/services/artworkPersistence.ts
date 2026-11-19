import type { OgItem } from '../types/OgItem';
import { mediaArtwork } from '../modules/media/metadata';
import { useLibraryStore } from '../store/useLibraryStore';

/**
 * Keeps decoded album art / video frames / PDF covers on the item itself, so
 * the next launch paints real artwork on the first frame instead of waiting
 * for native extraction again. Photos are deliberately excluded: caching every
 * photo thumbnail would bloat the library database.
 */
const PERSISTED_MIME = /^(audio|video)\//;

const pending = new Map<string, string>();
let timer: ReturnType<typeof setTimeout> | undefined;

function shouldPersist(item: OgItem): boolean {
  const mime = item.mime ?? '';
  return PERSISTED_MIME.test(mime) || mime === 'application/pdf';
}

export function rememberArtwork(item: OgItem, dataUrl: string): void {
  if (!dataUrl.startsWith('data:image/')) return;
  if (!shouldPersist(item) || mediaArtwork(item) || pending.has(item.id)) return;
  pending.set(item.id, dataUrl);
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void flushArtwork(), 1200);
}

/** Writes everything queued in one batch so a screenful of covers is one save. */
export async function flushArtwork(): Promise<void> {
  if (timer) {
    clearTimeout(timer);
    timer = undefined;
  }
  if (pending.size === 0) return;
  const entries = [...pending];
  pending.clear();

  const store = useLibraryStore.getState();
  const current = new Map(store.items.map((item) => [item.id, item]));
  const updates = entries.flatMap(([id, dataUrl]) => {
    const item = current.get(id);
    if (!item || mediaArtwork(item)) return [];
    return [{ ...item, metadata: { ...item.metadata, artwork: dataUrl } }];
  });
  if (updates.length === 0) return;
  try {
    await store.upsertItems(updates);
  } catch {
    // Artwork is a convenience; a failed save must never fail the screen.
  }
}
