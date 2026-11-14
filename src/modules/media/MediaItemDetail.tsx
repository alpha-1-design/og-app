import { useEffect, useRef } from 'react';
import { ArrowLeft, CheckCircle2, Play, Share2, X } from 'lucide-react';
import type { OgItem } from '../../types/OgItem';
import { shareItem } from '../../services/share';
import { formatMediaTime, mediaDuration, mediaSize, mediaYear, metadataList, metadataText } from './metadata';
import { MediaArtwork } from './MediaArtwork';
import type { MediaOrganization } from '../../types/MediaOrganization';

interface MediaItemDetailProps {
  item: OgItem;
  kind: 'audio' | 'video';
  onClose: () => void;
  onPlay?: (item: OgItem) => void;
  organizations?: MediaOrganization[];
  onOrganizationChange?: (item: OgItem, organizationId: string, assigned: boolean) => void;
  organizationError?: string | null;
  watched?: boolean;
  onToggleWatched?: (item: OgItem, watched: boolean) => void;
  stats?: string;
}

export function MediaItemDetail({ item, kind, onClose, onPlay, organizations = [], onOrganizationChange, organizationError, watched, onToggleWatched, stats }: MediaItemDetailProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const closeAction = useRef(onClose);
  closeAction.current = onClose;

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeAction.current();
      }
      if (event.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ));
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      previousFocus?.focus();
    };
  }, []);

  const duration = mediaDuration(item);
  const progress = item.progress && item.progress.pos > 0 ? item.progress.pos : undefined;
  const genres = metadataList(item, 'genres', 'genre');
  const details = [
    ['Year', mediaYear(item)],
    ['Runtime', duration === undefined ? undefined : formatMediaTime(duration)],
    ['Genre', genres.length ? genres.join(', ') : undefined],
    ['Format', item.mime || undefined],
    ['Size', mediaSize(item.size) || undefined],
    ['Codec', metadataText(item, 'codec', 'videoCodec', 'audioCodec')],
    ['Resolution', metadataText(item, 'resolution')],
    ['Audio', metadataText(item, 'audio', 'audioFormat', 'channels')],
    ['Added', Number.isFinite(item.createdAt) ? new Date(item.createdAt).toLocaleDateString() : undefined],
  ].filter((entry): entry is [string, string] => Boolean(entry[1]));
  const description = metadataText(item, 'description', 'summary', 'plot');
  const artist = metadataText(item, 'artist', 'artists');
  const album = metadataText(item, 'album', 'albumTitle');
  const accent = kind === 'audio' ? 'var(--accent-music)' : 'var(--accent-movies)';

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--scrim)] sm:items-center sm:p-6">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="media-detail-title"
        tabIndex={-1}
        className="flex max-h-[92dvh] w-full flex-col overflow-y-auto rounded-t-2xl border-t border-[var(--border)] bg-[var(--surface)] p-4 pb-[var(--safe-area-bottom)] sm:max-w-2xl sm:rounded-2xl sm:border sm:p-6"
      >
        <div className="mb-4 flex items-center justify-between">
          <button ref={closeRef} type="button" onClick={onClose} className="flex min-h-12 items-center gap-2 rounded-lg px-3 text-sm font-medium hover:bg-[var(--hover)]">
            <ArrowLeft size={18} aria-hidden="true" />
            Back to {kind === 'audio' ? 'music' : 'movies'}
          </button>
          <button type="button" onClick={onClose} aria-label="Close details" className="flex min-h-12 min-w-12 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--hover)]">
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="grid gap-5 sm:grid-cols-[minmax(0,180px)_1fr]">
          <div className="mx-auto w-2/3 max-w-48 sm:mx-0 sm:w-full">
            <div className={kind === 'audio' ? 'text-[var(--accent-music)]' : 'text-[var(--accent-movies)]'}>
              <MediaArtwork item={item} shape={kind === 'video' ? 'poster' : 'square'} />
            </div>
          </div>
          <div className="min-w-0">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide" style={{ color: accent }}>{kind === 'audio' ? 'Music' : 'Movie'}</p>
            <h2 id="media-detail-title" className="break-words text-xl font-semibold leading-tight">{item.title}</h2>
            {(artist || album) && <p className="mt-2 text-sm text-[var(--muted)]">{[artist, album].filter(Boolean).join(' · ')}</p>}
            {progress !== undefined && duration !== undefined && duration > 0 && (
              <div className="mt-4">
                <div className="mb-1 flex justify-between text-xs text-[var(--muted)]">
                  <span>Resume at {formatMediaTime(progress)}</span>
                  <span>{formatMediaTime(duration)}</span>
                </div>
                <div
                  role="progressbar"
                  aria-label="Playback progress"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(Math.min(100, (progress / duration) * 100))}
                  className="h-1 overflow-hidden rounded-full bg-[var(--surface-3)]"
                >
                  <div className="h-full rounded-full" style={{ width: `${Math.min(100, (progress / duration) * 100)}%`, background: accent }} />
                </div>
              </div>
            )}
            {description && <p className="mt-4 text-sm leading-relaxed text-[var(--muted)]">{description}</p>}
            {stats && <p className="mt-3 break-words font-mono text-xs text-[var(--muted)]">{stats}</p>}
            <button
              type="button"
              onClick={() => onPlay?.(item)}
              disabled={!onPlay}
              aria-describedby={!onPlay ? 'media-playback-status' : undefined}
              className="mt-5 flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[var(--accent-ink)] px-5 text-sm font-semibold text-[var(--bg)] disabled:cursor-not-allowed disabled:opacity-70"
            >
              <Play size={16} fill="currentColor" aria-hidden="true" />
              {onPlay ? (progress ? 'Resume' : 'Play') : 'Playback unavailable'}
            </button>
            <button
              type="button"
              onClick={() => void shareItem(item)}
              className="mt-2 flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[var(--border)] px-5 text-sm font-medium hover:bg-[var(--hover)]"
            >
              <Share2 size={16} aria-hidden="true" /> Share
            </button>
            {kind === 'video' && onToggleWatched && (
              <button
                type="button"
                onClick={() => onToggleWatched(item, !watched)}
                className="mt-2 flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[var(--border)] px-5 text-sm font-medium hover:bg-[var(--hover)]"
              >
                <CheckCircle2 size={16} aria-hidden="true" /> {watched ? 'Mark as unwatched' : 'Mark as watched'}
              </button>
            )}
            {!onPlay && <p id="media-playback-status" className="mt-2 text-xs text-[var(--muted)]">Playback is unavailable until a player is connected.</p>}
          </div>
        </div>

        {details.length > 0 && (
          <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-[var(--border)] pt-4 sm:grid-cols-3">
            {details.map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className="text-xs text-[var(--muted)]">{label}</dt>
                <dd className="mt-1 break-words text-sm">{value}</dd>
              </div>
            ))}
          </dl>
        )}

        {organizations.length > 0 && onOrganizationChange && (
          <fieldset className="mt-6 border-t border-[var(--border)] pt-4">
            <legend className="mb-2 text-sm font-semibold">Organize this item</legend>
            {organizationError && <p role="alert" className="mb-2 text-sm text-[var(--danger)]">{organizationError}</p>}
            <div className="grid gap-1 sm:grid-cols-2">
              {organizations.map((organization) => {
                const checked = item.organizationIds?.includes(organization.id) ?? false;
                return (
                  <label key={organization.id} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg px-2 text-sm hover:bg-[var(--hover)]">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(event) => onOrganizationChange(item, organization.id, event.target.checked)}
                      className="h-5 w-5 accent-[var(--accent-ink)]"
                    />
                    <span className="min-w-0 truncate">{organization.name}</span>
                    <span className="ml-auto shrink-0 text-xs text-[var(--muted)]">{organization.kind}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}
      </div>
    </div>
  );
}
