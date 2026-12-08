import { useState } from 'react';
import { Check, CheckCheck, ImagePlus, Mic2, Pencil, Play, Scissors, Share2, Trash2, X } from 'lucide-react';
import type { OgItem } from '../../types/OgItem';
import { useShareStore } from '../../store/useShareStore';
import { formatMediaTime, formatMediaTimestamp, mediaDuration, mediaSize, mediaSource, mediaYear, metadataList, metadataNumber, metadataText } from './metadata';
import { useLibraryStore } from '../../store/useLibraryStore';
import { CoverArtSheet } from '../../components/media/CoverArtSheet';
import { LyricsSearchSheet } from '../../components/player/LyricsSearchSheet';
import { MediaArtwork } from './MediaArtwork';
import type { MediaOrganization } from '../../types/MediaOrganization';
import { Sheet } from '../../components/ui/Sheet';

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
  /** Actions offered by the module that owns the item. */
  onTrim?: () => void;
  onDelete?: () => void;
  onRename?: () => void;
  /** Keeps the module's selected copy in sync after artwork or lyrics change. */
  onItemChange?: (item: OgItem) => void;
}

const FORMAT_NAMES: Record<string, string> = {
  'audio/mpeg': 'MP3',
  'audio/mp4': 'M4A',
  'audio/x-m4a': 'M4A',
  'audio/aac': 'AAC',
  'audio/flac': 'FLAC',
  'audio/x-flac': 'FLAC',
  'audio/ogg': 'OGG',
  'audio/wav': 'WAV',
  'audio/x-wav': 'WAV',
  'video/mp4': 'MP4',
  'video/x-matroska': 'MKV',
  'video/quicktime': 'MOV',
  'video/webm': 'WebM',
  'video/3gpp': '3GP',
};

/** Shows "MP3" or "MP4" instead of a raw MIME type. */
function formatLabel(mime: string | undefined): string | undefined {
  if (!mime) return undefined;
  const known = FORMAT_NAMES[mime.toLowerCase()];
  if (known) return known;
  const subtype = mime.split('/')[1]?.replace(/^x-/, '');
  return subtype ? subtype.toUpperCase() : undefined;
}

export function MediaItemDetail({
  item,
  kind,
  onClose,
  onPlay,
  organizations = [],
  onOrganizationChange,
  organizationError,
  watched,
  onToggleWatched,
  stats,
  onTrim,
  onDelete,
  onRename,
  onItemChange,
}: MediaItemDetailProps) {
  const [coverOpen, setCoverOpen] = useState(false);
  const [lyricsOpen, setLyricsOpen] = useState(false);
  const [coverNotice, setCoverNotice] = useState<string | null>(null);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);
  const persistItem = (updated: OgItem) => useLibraryStore.getState().upsertItem(updated);
  const applyLyrics = async (text: string) => {
    const updated: OgItem = { ...item, metadata: { ...item.metadata, lyrics: text, lyricsSource: 'online' } };
    await persistItem(updated);
    onItemChange?.(updated);
    setCoverNotice(null);
    setInfoNotice('Lyrics saved to this track.');
  };
  const duration = mediaDuration(item);
  const progress = item.progress && item.progress.pos > 0 ? item.progress.pos : undefined;
  const genres = metadataList(item, 'genres', 'genre');
  const details = [
    ['Year', mediaYear(item)],
    ['Runtime', duration === undefined ? undefined : formatMediaTime(duration)],
    ['Genre', genres.length ? genres.join(', ') : undefined],
    ['Format', formatLabel(item.mime)],
    ['Size', mediaSize(item.size) || undefined],
    ['Codec', metadataText(item, 'codec', 'videoCodec', 'audioCodec')],
    ['Resolution', metadataText(item, 'resolution')],
    ['Source', mediaSource(item)],
    ['Added', formatMediaTimestamp(item.createdAt)],
    ['Modified', formatMediaTimestamp(item.modifiedAt)],
    ['Last played', formatMediaTimestamp(metadataNumber(item, 'lastPlayedAt'))],
  ].filter((entry): entry is [string, string] => Boolean(entry[1]));
  const description = metadataText(item, 'description', 'summary', 'plot');
  const artist = metadataText(item, 'artist', 'artists');
  const album = metadataText(item, 'album', 'albumTitle');
  const accent = kind === 'audio' ? 'var(--accent-music)' : 'var(--accent-movies)';
  const subtitle = [artist, album].filter(Boolean).join(' · ');

  return (
    <>
    <Sheet labelledBy="media-detail-title" size="screen" onClose={onClose}>
      <div className="px-5 pb-6 pt-3 sm:px-6">
        <div className="mb-5 flex items-center justify-between">
          <p className="text-xs font-semibold uppercase tracking-[0.16em]" style={{ color: accent }}>
            {kind === 'audio' ? 'Track' : 'Film'}
          </p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close details"
            className="flex size-11 items-center justify-center rounded-xl text-[var(--muted)] transition-colors hover:bg-[var(--hover)]"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="flex gap-4">
          <div className={`shrink-0 ${kind === 'video' ? 'w-24' : 'w-24'}`}>
            <MediaArtwork item={item} shape={kind === 'video' ? 'poster' : 'square'} />
            <div className="mt-2 grid gap-1.5">
              <button
                type="button"
                onClick={() => setCoverOpen(true)}
                className="flex min-h-10 w-full items-center justify-center gap-1 rounded-lg border border-[var(--border)] px-2 text-[11px] font-medium text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--text)]"
              >
                <ImagePlus size={12} aria-hidden="true" /> Cover
              </button>
              {kind === 'audio' && (
                <button
                  type="button"
                  onClick={() => setLyricsOpen(true)}
                  className="flex min-h-10 w-full items-center justify-center gap-1 rounded-lg border border-[var(--border)] px-2 text-[11px] font-medium text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--text)]"
                >
                  <Mic2 size={12} aria-hidden="true" /> Lyrics
                </button>
              )}
            </div>
          </div>
          <div className="min-w-0 flex-1 pt-1">
            <h2 id="media-detail-title" className="break-words text-[22px] font-semibold leading-snug tracking-[-0.02em]">
              {item.title}
            </h2>
            {subtitle && <p className="mt-1.5 truncate text-sm text-[var(--muted)]">{subtitle}</p>}
            {coverNotice && (
              <p role="alert" className="mt-1.5 text-xs text-[var(--danger)]">{coverNotice}</p>
            )}
            {infoNotice && (
              <p role="status" className="mt-1.5 text-xs text-[var(--muted)]">{infoNotice}</p>
            )}
            {progress !== undefined && duration !== undefined && duration > 0 && (
              <div className="mt-4">
                <div className="mb-1.5 flex justify-between text-xs text-[var(--muted)]">
                  <span>Resume at {formatMediaTime(progress)}</span>
                  <span>{formatMediaTime(duration)}</span>
                </div>
                <div
                  role="progressbar"
                  aria-label="Playback progress"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(Math.min(100, (progress / duration) * 100))}
                  className="h-1.5 overflow-hidden rounded-full bg-[var(--surface-3)]"
                >
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${Math.min(100, (progress / duration) * 100)}%`, background: accent }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {description && <p className="mt-5 text-sm leading-relaxed text-[var(--muted)]">{description}</p>}
        {stats && <p className="mt-3 break-words font-mono text-xs text-[var(--muted)]">{stats}</p>}

        <div className="mt-6 flex gap-2">
          <button
            type="button"
            onClick={() => onPlay?.(item)}
            disabled={!onPlay}
            aria-describedby={!onPlay ? 'media-playback-status' : undefined}
            className="flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-2xl og-glass-btn text-sm font-semibold text-[var(--bg)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Play size={16} fill="currentColor" aria-hidden="true" />
            {onPlay ? (progress ? 'Resume' : 'Play') : 'Playback unavailable'}
          </button>
          {onToggleWatched && (
            <button
              type="button"
              onClick={() => onToggleWatched(item, !watched)}
              aria-label={watched ? 'Mark as unwatched' : 'Mark as watched'}
              aria-pressed={Boolean(watched)}
              title={watched ? 'Mark as unwatched' : 'Mark as watched'}
              className="flex size-[52px] items-center justify-center rounded-2xl border border-[var(--border)] text-[var(--text-2)] transition-colors hover:bg-[var(--hover)]"
            >
              {watched ? <CheckCheck size={17} aria-hidden="true" /> : <Check size={17} aria-hidden="true" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => useShareStore.getState().open(item)}
            aria-label="Share"
            className="flex size-[52px] items-center justify-center rounded-2xl border border-[var(--border)] text-[var(--text-2)] transition-colors hover:bg-[var(--hover)]"
          >
            <Share2 size={17} aria-hidden="true" />
          </button>
        </div>
        {!onPlay && (
          <p id="media-playback-status" className="mt-2 text-xs text-[var(--muted)]">
            Playback is unavailable until a player is connected.
          </p>
        )}
        {(onTrim || onDelete || onRename) && (
          <div className="mt-2 flex flex-wrap gap-2">
            {onRename && (
              <button
                type="button"
                onClick={onRename}
                className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl border border-[var(--border)] text-sm font-medium transition-colors hover:bg-[var(--hover)]"
              >
                <Pencil size={16} aria-hidden="true" /> Rename
              </button>
            )}
            {onTrim && (
              <button
                type="button"
                onClick={onTrim}
                className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl border border-[var(--border)] text-sm font-medium transition-colors hover:bg-[var(--hover)]"
              >
                <Scissors size={16} aria-hidden="true" /> Trim
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                onClick={onDelete}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-[var(--danger)] text-sm font-medium text-[var(--danger)] transition-colors hover:bg-[var(--danger-soft)]"
              >
                <Trash2 size={16} aria-hidden="true" /> Delete
              </button>
            )}
          </div>
        )}

        {details.length > 0 && (
          <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-4 border-t border-[var(--border)] pt-5">
            {details.map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className="text-[11px] uppercase tracking-wide text-[var(--muted-2)]">{label}</dt>
                <dd className="mt-1 break-words text-sm">{value}</dd>
              </div>
            ))}
          </dl>
        )}

        {organizations.length > 0 && onOrganizationChange && (
          <fieldset className="mt-6 border-t border-[var(--border)] pt-5">
            <legend className="mb-2 text-sm font-semibold">Organize this item</legend>
            {organizationError && (
              <p role="alert" className="mb-2 text-sm text-[var(--danger)]">
                {organizationError}
              </p>
            )}
            <div className="grid gap-1">
              {organizations.map((organization) => {
                const checked = item.organizationIds?.includes(organization.id) ?? false;
                return (
                  <label
                    key={organization.id}
                    className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-2 text-sm hover:bg-[var(--hover)]"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(event) => onOrganizationChange(item, organization.id, event.target.checked)}
                      className="size-5 accent-[var(--accent-ink)]"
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
    </Sheet>
    {coverOpen && (
      <CoverArtSheet
        item={item}
        onClose={() => setCoverOpen(false)}
        onSave={persistItem}
        onApplied={(updated) => {
          setCoverNotice(null);
          setInfoNotice('Cover saved to this item.');
          onItemChange?.(updated);
        }}
      />
    )}
    {lyricsOpen && kind === 'audio' && (
      <LyricsSearchSheet
        title={item.title}
        artist={metadataText(item, 'artist', 'artists') ?? ''}
        onClose={() => setLyricsOpen(false)}
        onApply={(text) => {
          void applyLyrics(text).catch(() => setCoverNotice('The lyrics could not be saved.'));
        }}
      />
    )}
    </>
  );
}
