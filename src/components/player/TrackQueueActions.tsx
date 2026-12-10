import { useEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { Heart, ImagePlus, ListEnd, ListMinus, ListPlus, ListStart, MoreVertical } from 'lucide-react';
import type { OgItem } from '../../types/OgItem';
import { entryFrom, usePlayerStore } from '../../store/usePlayerStore';
import { generateCoverDataUrl, hasStoredArtwork } from '../../services/coverArt';
import { useAppearanceStore } from '../../store/useAppearanceStore';

interface TrackQueueActionsProps {
  item: OgItem;
  onUpdateItem?: (item: OgItem) => Promise<void>;
  onAddToPlaylist?: () => void;
  /** Provided while a playlist is open, so the track can be taken out of it. */
  onRemoveFromPlaylist?: () => void;
}

/**
 * Per-track menu: queue controls backed by the real player queue, plus a
 * persisted "liked" flag stored on the item itself so it survives rescans.
 */
export function TrackQueueActions({ item, onUpdateItem, onAddToPlaylist, onRemoveFromPlaylist }: TrackQueueActionsProps) {
  const [open, setOpen] = useState(false);
  const [openAbove, setOpenAbove] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [saving, setSaving] = useState(false);
  const enqueue = usePlayerStore((state) => state.enqueue);
  const coverStyle = useAppearanceStore((state) => state.coverStyle);
  const liked = item.metadata.favorite === true;

  const close = () => setOpen(false);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const toggleLiked = async () => {
    if (!onUpdateItem || saving) return;
    setSaving(true);
    close();
    try {
      await onUpdateItem({ ...item, metadata: { ...item.metadata, favorite: !liked } });
    } finally {
      setSaving(false);
    }
  };

  const createCover = async () => {
    if (!onUpdateItem || saving) return;
    setSaving(true);
    close();
    try {
      await onUpdateItem({
        ...item,
        metadata: { ...item.metadata, artwork: generateCoverDataUrl(item, coverStyle) },
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={clsx('relative shrink-0', open && 'z-30')}>
      <button
        ref={buttonRef}
        type="button"
        aria-label={`Options for ${item.title}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          const rect = buttonRef.current?.getBoundingClientRect();
          // Flip above when the row sits near the bottom edge; the menu is
          // ~190px tall and must stay fully reachable on a phone.
          setOpenAbove(Boolean(rect && window.innerHeight - rect.bottom < 220 && rect.top > 220));
          setOpen((value) => !value);
        }}
        className="flex min-h-11 min-w-9 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--hover)]"
      >
        <MoreVertical aria-hidden="true" size={16} />
      </button>
      {open && (
        <>
          <button type="button" aria-label="Close track options" className="fixed inset-0 z-10 cursor-default" onClick={close} />
          <div
            role="menu"
            className={clsx(
              'absolute right-0 z-20 w-44 overflow-hidden rounded-[var(--r-md)] border border-[var(--border)] bg-[var(--surface)] py-1 shadow-lg',
              openAbove ? 'bottom-full mb-1' : 'top-full mt-1',
            )}
          >
            <button
              type="button"
              role="menuitem"
              className="menu-item"
              onClick={() => {
                enqueue(entryFrom(item), 'next');
                close();
              }}
            >
              <ListStart size={14} /> Play next
            </button>
            <button
              type="button"
              role="menuitem"
              className="menu-item"
              onClick={() => {
                enqueue(entryFrom(item), 'later');
                close();
              }}
            >
              <ListEnd size={14} /> Add to queue
            </button>
            {onAddToPlaylist && (
              <button
                type="button"
                role="menuitem"
                className="menu-item"
                onClick={() => {
                  close();
                  onAddToPlaylist();
                }}
              >
                <ListPlus size={14} /> Add to playlist
              </button>
            )}
            {onRemoveFromPlaylist && (
              <button
                type="button"
                role="menuitem"
                className="menu-item"
                onClick={() => {
                  close();
                  onRemoveFromPlaylist();
                }}
              >
                <ListMinus size={14} /> Remove from playlist
              </button>
            )}
            {onUpdateItem && !hasStoredArtwork(item) && (
              <button type="button" role="menuitem" className="menu-item" onClick={() => void createCover()}>
                <ImagePlus size={14} /> Create cover art
              </button>
            )}
            {onUpdateItem && (
              <button type="button" role="menuitem" className="menu-item" onClick={() => void toggleLiked()}>
                <Heart size={14} fill={liked ? 'currentColor' : 'none'} />
                {liked ? 'Remove from Liked' : 'Add to Liked'}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
