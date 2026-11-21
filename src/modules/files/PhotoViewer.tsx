import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Crop,
  FileUp,
  Info,
  LoaderCircle,
  Pencil,
  SlidersHorizontal,
  Trash2,
  Wallpaper,
  X,
} from 'lucide-react';
import type { OgItem } from '../../types/OgItem';
import { getPlatform } from '../../platform/runtime';
import { deviceScanner } from '../../platform/capacitor/deviceScanner';
import { isOgTrashed } from '../../services/trash';
import { useShareStore } from '../../store/useShareStore';
import { PhotoEditor, type PhotoEditMode } from './PhotoEditor';
import { WallpaperSheet } from './WallpaperSheet';

/** Full-resolution-ish decode for the on-screen viewer (tiles use 512 px). */
const VIEWER_MAX_PX = 2048;
const ZOOM = 2.5;

const cache = new Map<string, Promise<string | null>>();

function loadPhoto(item: OgItem): Promise<string | null> {
  const uri = item.sourcePath;
  const stored = typeof item.metadata.artwork === 'string' ? item.metadata.artwork : null;
  if (!uri) return Promise.resolve(stored);
  if (getPlatform().kind !== 'capacitor') return Promise.resolve(uri);
  const key = `${item.id}:${VIEWER_MAX_PX}`;
  const existing = cache.get(key);
  if (existing) return existing;
  const request = deviceScanner
    .getThumbnail(uri, item.mime ?? '', VIEWER_MAX_PX)
    .catch(() => null)
    .then((result) => {
      if (!result) cache.delete(key);
      return result ?? stored;
    });
  cache.set(key, request);
  return request;
}

function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return 'Unknown size';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value)} ${units[unit]}`;
}

function formatDate(timestamp: number): string {
  return Number.isFinite(timestamp) && timestamp > 0
    ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(timestamp)
    : 'Unknown date';
}

function descriptionOf(item: OgItem): string {
  for (const key of ['description', 'caption', 'notes', 'summary']) {
    const value = item.metadata[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
}

interface PhotoViewerProps {
  photos: OgItem[];
  initialId: string;
  onClose: () => void;
  /** Runs the Android-confirmed delete; resolves true when the photo is gone. */
  onDelete?: (item: OgItem) => Promise<boolean>;
  /** Reversible alternative: tags the library item as OG Trash and keeps the file. */
  onMoveToTrash?: (item: OgItem) => void;
  /** Persists an edited copy and resolves the saved item, if any. */
  onSaveEdit?: (dataUrl: string, original: OgItem) => Promise<OgItem | null>;
}

/**
 * Full-screen photo viewer: the picture at decode size, swipe between photos,
 * double-tap to zoom and drag to pan. Never hands the photo to another app.
 * The overflow menu owns the actions (details, share, draw, crop, adjust, delete)
 * so a photo never opens a metadata sheet before it opens itself.
 */
export function PhotoViewer({ photos, initialId, onClose, onDelete, onMoveToTrash, onSaveEdit }: PhotoViewerProps) {
  const [index, setIndex] = useState(() => Math.max(0, photos.findIndex((photo) => photo.id === initialId)));
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [menuOpen, setMenuOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [wallpaperOpen, setWallpaperOpen] = useState(false);
  const [editMode, setEditMode] = useState<PhotoEditMode | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmTrash, setConfirmTrash] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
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

  const share = () => {
    setMenuOpen(false);
    if (!photo.sourcePath) {
      setNotice('This photo has no shareable device location.');
      return;
    }
    useShareStore.getState().open(photo);
  };

  const saveEdited = async (dataUrl: string) => {
    if (!onSaveEdit) return;
    const saved = await onSaveEdit(dataUrl, photo);
    setEditMode(null);
    setNotice(saved ? 'Saved a copy in OG.' : null);
  };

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
          aria-label="Photo options"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
          className={`grid size-11 place-items-center rounded-full ${menuOpen ? 'bg-white text-black' : 'bg-white/10 active:bg-white/20'}`}
        >
          <MoreVerticalIcon />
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
            alt={descriptionOf(photo) || photo.title || 'Photo'}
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
        {notice ?? (photos.length > 1 ? `${safeIndex + 1} of ${photos.length} · double-tap to zoom` : 'Double-tap to zoom')}
      </footer>

      {menuOpen && (
        <div className="absolute inset-0 z-10" role="presentation" onClick={() => setMenuOpen(false)}>
          <section
            role="menu"
            aria-label="Photo actions"
            onClick={(event) => event.stopPropagation()}
            className="absolute inset-x-3 bottom-[calc(var(--safe-area-bottom)+16px)] mx-auto max-w-sm overflow-hidden rounded-2xl border border-white/15 bg-[#1b1a18] p-1.5 shadow-2xl"
          >
            <MenuItem icon={<Info size={17} />} label="Details & description" onClick={() => { setMenuOpen(false); setDetailsOpen(true); }} />
            {photo.sourcePath && getPlatform().kind === 'capacitor' && (
              <MenuItem icon={<Wallpaper size={17} />} label="Set as wallpaper" onClick={() => { setMenuOpen(false); setWallpaperOpen(true); }} />
            )}
            <MenuItem icon={<FileUp size={17} />} label="Share" onClick={share} />
            {/* The editors need the decoded bitmap; a failed load has nothing to draw on. */}
            {src && <MenuItem icon={<Pencil size={17} />} label="Draw" onClick={() => { setMenuOpen(false); setEditMode('draw'); }} />}
            {src && <MenuItem icon={<Crop size={17} />} label="Crop" onClick={() => { setMenuOpen(false); setEditMode('crop'); }} />}
            {src && <MenuItem icon={<SlidersHorizontal size={17} />} label="Edit" onClick={() => { setMenuOpen(false); setEditMode('edit'); }} />}
            {onMoveToTrash && !isOgTrashed(photo) && (
              <MenuItem
                icon={<Trash2 size={17} />}
                label="Move to OG Trash"
                onClick={() => { setMenuOpen(false); setConfirmTrash(true); }}
              />
            )}
            {onDelete && getPlatform().kind === 'capacitor' && photo.sourcePath?.startsWith('content://media/') && (
              <MenuItem
                icon={<Trash2 size={17} />}
                label="Delete from device"
                danger
                onClick={() => { setMenuOpen(false); setConfirmDelete(true); }}
              />
            )}
          </section>
        </div>
      )}

      {detailsOpen && (
        <div className="absolute inset-0 z-20 flex flex-col justify-end bg-black/60" role="presentation" onClick={() => setDetailsOpen(false)}>
          <section
            role="dialog"
            aria-modal="true"
            aria-label="Photo details"
            onClick={(event) => event.stopPropagation()}
            className="max-h-[80%] overflow-y-auto rounded-t-2xl bg-[#1b1a18] px-5 pb-[calc(var(--safe-area-bottom)+20px)] pt-4"
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold">Details</h2>
              <button type="button" aria-label="Close details" onClick={() => setDetailsOpen(false)} className="grid size-10 place-items-center rounded-full bg-white/10">
                <X size={17} aria-hidden="true" />
              </button>
            </div>
            {descriptionOf(photo) ? (
              <p className="mb-4 whitespace-pre-wrap text-sm leading-relaxed text-white/85">{descriptionOf(photo)}</p>
            ) : (
              <p className="mb-4 text-sm text-white/50">No description saved with this photo.</p>
            )}
            <dl className="grid gap-3 text-sm">
              {[
                ['Name', photo.title || 'Untitled photo'],
                ['Type', photo.mime || 'image'],
                ['Size', formatSize(photo.size)],
                ['Modified', formatDate(photo.modifiedAt)],
                ...(photo.metadata.width && photo.metadata.height
                  ? [['Dimensions', `${String(photo.metadata.width)} × ${String(photo.metadata.height)}`]]
                  : []),
                ...(photo.sourcePath ? [['Location', photo.sourcePath]] : []),
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs text-white/50">{label}</dt>
                  <dd className="mt-0.5 break-all text-white/90">{value}</dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
      )}

      {editMode && src && (
        <PhotoEditor src={src} mode={editMode} onCancel={() => setEditMode(null)} onSave={saveEdited} />
      )}

      {wallpaperOpen && <WallpaperSheet photo={photo} photos={photos} onClose={() => setWallpaperOpen(false)} />}

      {confirmTrash && (
        <div className="absolute inset-0 z-30 grid place-items-end bg-black/60 p-4" role="presentation" onClick={() => setConfirmTrash(false)}>
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="viewer-trash-title"
            onClick={(event) => event.stopPropagation()}
            className="w-full rounded-2xl bg-[#1b1a18] p-5"
          >
            <h2 id="viewer-trash-title" className="text-base font-semibold">Move to OG Trash?</h2>
            <p className="mt-2 text-sm text-white/60">
              {photo.title || 'This photo'} moves out of your OG library. It stays on your device and can be restored from OG Trash at any time.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmTrash(false)} className="min-h-11 rounded-lg px-4 text-sm text-white/80">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!onMoveToTrash) return;
                  onMoveToTrash(photo);
                  setConfirmTrash(false);
                  onClose();
                }}
                className="min-h-11 rounded-lg bg-[var(--danger)] px-4 text-sm font-semibold text-white"
              >
                Move to trash
              </button>
            </div>
          </section>
        </div>
      )}

      {confirmDelete && (
        <div className="absolute inset-0 z-30 grid place-items-end bg-black/60 p-4" role="presentation" onClick={() => setConfirmDelete(false)}>
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="viewer-delete-title"
            onClick={(event) => event.stopPropagation()}
            className="w-full rounded-2xl bg-[#1b1a18] p-5"
          >
            <h2 id="viewer-delete-title" className="text-base font-semibold">Delete this photo?</h2>
            <p className="mt-2 text-sm text-white/60">
              Android will ask you to confirm. The photo is removed from OG only after Android approves it.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmDelete(false)} className="min-h-11 rounded-lg px-4 text-sm text-white/80">
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (!onDelete) return;
                  setBusy(true);
                  void onDelete(photo)
                    .then((deleted) => {
                      if (deleted) onClose();
                      else setNotice('Android canceled the request. The photo is still here.');
                    })
                    .catch((cause: unknown) => setNotice(cause instanceof Error ? cause.message : 'The photo could not be deleted.'))
                    .finally(() => {
                      setBusy(false);
                      setConfirmDelete(false);
                    });
                }}
                className="min-h-11 rounded-lg bg-[var(--danger)] px-4 text-sm font-semibold text-white disabled:opacity-60"
              >
                {busy ? 'Deleting…' : 'Continue'}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function MoreVerticalIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <circle cx="12" cy="5" r="1.9" />
      <circle cx="12" cy="12" r="1.9" />
      <circle cx="12" cy="19" r="1.9" />
    </svg>
  );
}

function MenuItem({ icon, label, onClick, danger = false }: { icon: ReactNode; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={`flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm ${danger ? 'text-[var(--danger)]' : 'text-white'} active:bg-white/10`}
    >
      <span aria-hidden="true" className={danger ? 'text-[var(--danger)]' : 'text-white/70'}>{icon}</span>
      {label}
    </button>
  );
}
