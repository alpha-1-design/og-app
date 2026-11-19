import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, FileUp, LoaderCircle, X } from 'lucide-react';
import type { OgItem } from '../../types/OgItem';
import { getPlatform } from '../../platform/runtime';
import { deviceScanner } from '../../platform/capacitor/deviceScanner';
import { useShareStore } from '../../store/useShareStore';

/** Full-resolution-ish decode for the on-screen viewer (tiles use 512 px). */
const VIEWER_MAX_PX = 2048;
const ZOOM = 2.5;

const cache = new Map<string, Promise<string | null>>();

function loadPhoto(item: OgItem): Promise<string | null> {
  const uri = item.sourcePath;
  if (!uri) return Promise.resolve(null);
  if (getPlatform().kind !== 'capacitor') return Promise.resolve(uri);
  const key = `${item.id}:${VIEWER_MAX_PX}`;
  const existing = cache.get(key);
  if (existing) return existing;
  const request = deviceScanner
    .getThumbnail(uri, item.mime ?? '', VIEWER_MAX_PX)
    .catch(() => null)
    .then((result) => {
      if (!result) cache.delete(key);
      return result;
    });
  cache.set(key, request);
  return request;
}

interface PhotoViewerProps {
  photos: OgItem[];
  initialId: string;
  onClose: () => void;
}

/**
 * Full-screen photo viewer: the picture at decode size, swipe between photos,
 * double-tap to zoom and drag to pan. Never hands the photo to another app.
 */
export function PhotoViewer({ photos, initialId, onClose }: PhotoViewerProps) {
  const [index, setIndex] = useState(() => Math.max(0, photos.findIndex((photo) => photo.id === initialId)));
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const gesture = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const lastTap = useRef(0);
  const photosRef = useRef(photos);
  photosRef.current = photos;

  const safeIndex = Math.min(index, Math.max(0, photos.length - 1));
  const photo = photos[safeIndex];
  const photoId = photo?.id ?? '';

  useEffect(() => {
    const target = photosRef.current.find((entry) => entry.id === photoId);
    if (!target) return;
    let cancelled = false;
    setSrc(null);
    setFailed(false);
    setZoomed(false);
    setPan({ x: 0, y: 0 });
    void loadPhoto(target).then((result) => {
      if (cancelled) return;
      setSrc(result);
      setFailed(!result);
    });
    return () => {
      cancelled = true;
    };
  }, [photoId]);

  const step = (direction: -1 | 1) => {
    setIndex((current) => Math.min(photos.length - 1, Math.max(0, current + direction)));
  };

  const toggleZoom = () => {
    setZoomed((current) => {
      if (current) setPan({ x: 0, y: 0 });
      return !current;
    });
  };

  if (!photo) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Photo viewer: ${photo.title || 'Photo'}`}
      className="fixed inset-0 z-[60] flex flex-col bg-black text-white"
    >
      <header className="flex flex-none items-center gap-2 px-3 pb-2 pt-[calc(var(--safe-area-top)+8px)]">
        <button
          type="button"
          aria-label="Close photo"
          onClick={onClose}
          className="grid size-11 place-items-center rounded-full bg-white/10 active:bg-white/20"
        >
          <X size={20} aria-hidden="true" />
        </button>
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{photo.title || 'Photo'}</span>
        <button
          type="button"
          aria-label={`Share ${photo.title || 'photo'}`}
          onClick={() => useShareStore.getState().open(photo)}
          className="grid size-11 place-items-center rounded-full bg-white/10 active:bg-white/20"
        >
          <FileUp size={18} aria-hidden="true" />
        </button>
      </header>

      <div
        className="relative min-h-0 flex-1 touch-none select-none overflow-hidden"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          if (zoomed) gesture.current = { x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y };
          else swipe.current = { x: event.clientX, y: event.clientY };
        }}
        onPointerMove={(event) => {
          if (zoomed && gesture.current) {
            setPan({
              x: gesture.current.panX + (event.clientX - gesture.current.x),
              y: gesture.current.panY + (event.clientY - gesture.current.y),
            });
          }
        }}
        onPointerUp={(event) => {
          if (zoomed && gesture.current) {
            gesture.current = null;
            return;
          }
          const start = swipe.current;
          swipe.current = null;
          if (!start) return;
          const dx = event.clientX - start.x;
          const dy = event.clientY - start.y;
          if (Math.abs(dx) > 60 && Math.abs(dy) < 80) {
            step(dx < 0 ? 1 : -1);
            return;
          }
          if (Math.abs(dx) < 12 && Math.abs(dy) < 12) {
            const now = Date.now();
            if (now - lastTap.current < 300) toggleZoom();
            lastTap.current = now;
          }
        }}
        onDoubleClick={toggleZoom}
      >
        {src ? (
          <img
            src={src}
            alt={photo.title || 'Photo'}
            draggable={false}
            className="h-full w-full object-contain"
            style={{
              transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoomed ? ZOOM : 1})`,
              transition: gesture.current ? 'none' : 'transform 200ms ease-out',
            }}
          />
        ) : (
          <div className="grid h-full place-items-center text-sm text-white/70">
            {failed ? 'This photo could not be opened.' : <LoaderCircle className="animate-spin" aria-label="Loading photo" />}
          </div>
        )}

        {photos.length > 1 && (
          <>
            <button
              type="button"
              aria-label="Previous photo"
              disabled={safeIndex === 0}
              onClick={() => step(-1)}
              className="absolute left-1 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-black/35 text-white disabled:opacity-30"
            >
              <ChevronLeft size={22} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Next photo"
              disabled={safeIndex >= photos.length - 1}
              onClick={() => step(1)}
              className="absolute right-1 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-black/35 text-white disabled:opacity-30"
            >
              <ChevronRight size={22} aria-hidden="true" />
            </button>
          </>
        )}
      </div>

      <footer className="flex flex-none items-center justify-center pb-[calc(var(--safe-area-bottom)+10px)] pt-2 text-xs text-white/70">
        {photos.length > 1 ? `${safeIndex + 1} of ${photos.length} · double-tap to zoom` : 'Double-tap to zoom'}
      </footer>
    </div>
  );
}
