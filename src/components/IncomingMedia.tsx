import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { PhotoViewer } from '../modules/files/PhotoViewer';
import { TextViewer } from '../modules/files/TextViewer';
import { EpubReader } from '../modules/files/EpubReader';
import { isEpubFile, isTextFile } from '../modules/files/fileText';
import { getPlatform } from '../platform/runtime';
import { incomingItem, intentRouter, kindForMime, type IncomingMedia as IncomingPayload } from '../platform/capacitor/intentRouter';
import { entryFrom, usePlayerStore } from '../store/usePlayerStore';
import type { OgItem } from '../types/OgItem';

const DocumentReader = lazy(() =>
  import('../modules/documents/DocumentReader').then(({ DocumentReader }) => ({ default: DocumentReader })),
);

/**
 * Receives the media other apps hand to OG ("Open with" and shares). Photos
 * open in the full-screen viewer, videos and audio start in the player, and
 * documents Gos renders itself (PDF, EPUB, text) open in the same readers the
 * library uses — on a stand-in item.
 */
export function IncomingMedia() {
  const [photo, setPhoto] = useState<OgItem | null>(null);
  const [text, setText] = useState<OgItem | null>(null);
  const [book, setBook] = useState<OgItem | null>(null);
  const [pdf, setPdf] = useState<{ item: OgItem; bytes: ArrayBuffer } | null>(null);
  const generation = useRef(0);

  useEffect(() => {
    if (getPlatform().kind !== 'capacitor') return;
    const handle = (media: IncomingPayload) => {
      const kind = kindForMime(media.mime);
      if (!kind) return;
      const token = ++generation.current;
      // A second "Open with" must replace the previous viewer, not stack
      // full-screen readers on top of each other.
      setPhoto(null);
      setText(null);
      setBook(null);
      setPdf(null);
      const item = incomingItem(media, kind);

      if (kind === 'document') {
        if (isEpubFile(item)) {
          setBook(item);
          return;
        }
        if (isTextFile(item)) {
          setText(item);
          return;
        }
        if (!item.sourcePath) return;
        void getPlatform()
          .filesystem.readUriBytes(item.sourcePath)
          .then((bytes) => {
            if (token === generation.current) {
              setPdf({ item, bytes: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer });
            }
          })
          .catch(() => {
            if (token === generation.current) setText(item);
          });
        return;
      }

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

  return (
    <>
      {photo ? <PhotoViewer photos={[photo]} initialId={photo.id} onClose={() => setPhoto(null)} /> : null}
      {text ? <TextViewer item={text} onClose={() => setText(null)} /> : null}
      {book ? <EpubReader item={book} onClose={() => setBook(null)} /> : null}
      {pdf ? (
        <Suspense fallback={<div className="fixed inset-0 z-[70] bg-[var(--bg)]" />}>
          <DocumentReader
            item={pdf.item}
            bytes={pdf.bytes}
            initialPage={1}
            initialMarks={[]}
            initialCitations={[]}
            onProgress={() => undefined}
            onClose={() => setPdf(null)}
          />
        </Suspense>
      ) : null}
    </>
  );
}
