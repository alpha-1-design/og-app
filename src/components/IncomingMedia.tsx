import { useEffect, useState } from 'react';
import { PhotoViewer } from '../modules/files/PhotoViewer';
import { getPlatform } from '../platform/runtime';
import { incomingItem, intentRouter, kindForMime, type IncomingMedia } from '../platform/capacitor/intentRouter';
import { entryFrom, usePlayerStore } from '../store/usePlayerStore';
import type { OgItem } from '../types/OgItem';

/**
 * Receives the media other apps hand to OG ("Open with" and shares). Photos
 * open in the full-screen viewer, videos and audio start in the player —
 * the same surfaces the library uses, on a stand-in item.
 */
export function IncomingMedia() {
  const [photo, setPhoto] = useState<OgItem | null>(null);

  useEffect(() => {
    if (getPlatform().kind !== 'capacitor') return;
    const handle = (media: IncomingMedia) => {
      const kind = kindForMime(media.mime);
      if (!kind) return;
      const item = incomingItem(media, kind);
      if (kind === 'image') {
        setPhoto(item);
      } else {
        const entry = entryFrom(item);
        usePlayerStore.getState().play(entry, [entry]);
      }
    };
    void intentRouter.consumeIncomingMedia().then((media) => {
      if (media) handle(media);
    });
    return intentRouter.onIncomingMedia(handle);
  }, []);

  if (!photo) return null;
  return <PhotoViewer photos={[photo]} initialId={photo.id} onClose={() => setPhoto(null)} />;
}
