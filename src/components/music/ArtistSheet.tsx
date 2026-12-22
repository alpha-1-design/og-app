import { Play, Shuffle, X } from 'lucide-react';
import type { OgItem } from '../../types/OgItem';
import type { MusicArtist } from '../../services/musicArtists';
import { Sheet } from '../ui/Sheet';
import { MediaArtwork } from '../../modules/media/MediaArtwork';
import { formatMediaTime, mediaDuration } from '../../modules/media/metadata';

interface ArtistSheetProps {
  artist: MusicArtist;
  onClose: () => void;
  onPlay?: (item: OgItem, queue: OgItem[]) => void;
  onSelect?: (item: OgItem) => void;
  onShuffle?: (tracks: OgItem[]) => void;
}

/** Spotify-style artist page: circular portrait, then every song by that artist. */
export function ArtistSheet({ artist, onClose, onPlay, onSelect, onShuffle }: ArtistSheetProps) {
  const trackCount = `${artist.tracks.length} ${artist.tracks.length === 1 ? 'track' : 'tracks'}`;
  const albumCount = artist.albums.length > 0
    ? ` · ${artist.albums.length} ${artist.albums.length === 1 ? 'album' : 'albums'}`
    : '';
  return (
    <Sheet labelledBy="artist-sheet-title" onClose={onClose} size="screen">
      <header className="relative overflow-hidden border-b border-[var(--border)] px-4 pb-6 pt-3 text-center sm:px-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{ background: 'radial-gradient(120% 90% at 50% 0%, var(--accent-music-soft), transparent 70%)' }}
        />
        <div className="relative mb-2 flex justify-end">
          <button
            type="button"
            aria-label="Close artist"
            onClick={onClose}
            className="grid size-11 place-items-center rounded-full text-[var(--muted)] hover:bg-[var(--hover)]"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="relative mx-auto size-36 overflow-hidden rounded-full shadow-xl ring-2 ring-[var(--border)] sm:size-44">
          <MediaArtwork item={artist.artworkItem} shape="circle" monogram={artist.name} seed={artist.name} />
        </div>
        <p className="og-section-label relative mt-3 text-sm text-[var(--accent-music)]">Artist</p>
        <h2 id="artist-sheet-title" className="relative mt-0.5 text-2xl font-semibold">{artist.name}</h2>
        <p className="relative mt-1 text-sm text-[var(--muted)]">{trackCount}{albumCount}</p>
        <div className="relative mt-4 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            disabled={!onPlay}
            onClick={() => onPlay?.(artist.tracks[0], artist.tracks)}
            aria-label={`Play all ${artist.name}`}
            className="og-glass-btn inline-flex min-h-11 items-center gap-1.5 rounded-full px-5 text-sm font-semibold text-[var(--bg)] disabled:opacity-40"
          >
            <Play aria-hidden="true" size={15} fill="currentColor" /> Play
          </button>
          {onShuffle && (
            <button
              type="button"
              onClick={() => onShuffle(artist.tracks)}
              aria-label={`Shuffle ${artist.name}`}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[var(--border)] px-4 text-sm font-medium hover:bg-[var(--hover)]"
            >
              <Shuffle aria-hidden="true" size={15} /> Shuffle
            </button>
          )}
        </div>
      </header>
      <section aria-label={`Songs by ${artist.name}`} className="px-3 pb-6 pt-3 sm:px-5">
        <ul className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--surface)]">
          {artist.tracks.map((item, index) => {
            const duration = mediaDuration(item);
            const album = item.metadata.album ?? item.metadata.albumTitle;
            return (
              <li key={item.id} className="flex min-h-16 items-center gap-3 px-3 py-2">
                <span className="w-5 shrink-0 text-center font-mono text-xs tabular-nums text-[var(--muted)]">{index + 1}</span>
                <button
                  type="button"
                  onClick={() => (onPlay ? onPlay(item, artist.tracks) : onSelect?.(item))}
                  aria-label={`Play ${item.title} by ${artist.name}`}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-md text-left focus-visible:outline focus-visible:outline-[var(--focus-ring-width)] focus-visible:outline-[var(--accent-music)]"
                >
                  <span className="size-11 shrink-0">
                    <MediaArtwork item={item} />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{item.title}</span>
                    {typeof album === 'string' && album.trim() && (
                      <span className="block truncate text-xs text-[var(--muted)]">{album}</span>
                    )}
                  </span>
                </button>
                <span className="shrink-0 font-mono text-xs tabular-nums text-[var(--muted)]">
                  {duration === undefined ? '—' : formatMediaTime(duration)}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    </Sheet>
  );
}
