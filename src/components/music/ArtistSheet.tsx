import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Info, Play, Shuffle, X } from 'lucide-react';
import { clsx } from 'clsx';
import type { OgItem } from '../../types/OgItem';
import type { MusicArtist } from '../../services/musicArtists';
import { fallbackPalette, paletteForArtwork, type ArtworkPalette } from '../../services/artworkPalette';
import { artworkForItem } from '../../services/coverArt';
import { useAppearanceStore } from '../../store/useAppearanceStore';
import { usePlayerStore } from '../../store/usePlayerStore';
import { Sheet } from '../ui/Sheet';
import { MediaArtwork } from '../../modules/media/MediaArtwork';
import { AudioBars } from '../player/AudioBars';
import { formatMediaTime, mediaDuration, metadataText } from '../../modules/media/metadata';

interface ArtistSheetProps {
  artist: MusicArtist;
  onClose: () => void;
  onPlay?: (item: OgItem, queue: OgItem[]) => void;
  onSelect?: (item: OgItem) => void;
  onShuffle?: (tracks: OgItem[]) => void;
}

/** Spotify-style artist page: circular portrait, album filter, then every song by that artist. */
export function ArtistSheet({ artist, onClose, onPlay, onSelect, onShuffle }: ArtistSheetProps) {
  const coverStyle = useAppearanceStore((state) => state.coverStyle);
  const playingEntry = usePlayerStore((state) => state.current);
  const isPlaying = usePlayerStore((state) => state.isPlaying);
  const [selectedAlbum, setSelectedAlbum] = useState('');
  const [palette, setPalette] = useState<ArtworkPalette>(() => fallbackPalette(artist.name));

  const heroArt = useMemo(
    () => artworkForItem(artist.artworkItem, coverStyle, { clean: true }),
    [artist.artworkItem, coverStyle],
  );

  useEffect(() => {
    setSelectedAlbum('');
  }, [artist.name]);

  useEffect(() => {
    let cancelled = false;
    setPalette(fallbackPalette(artist.name));
    if (heroArt) {
      void paletteForArtwork(heroArt, artist.name).then((resolved) => {
        if (!cancelled) setPalette(resolved);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [artist.name, heroArt]);

  const visibleTracks = selectedAlbum
    ? artist.tracks.filter((item) => (metadataText(item, 'album', 'albumTitle') ?? '') === selectedAlbum)
    : artist.tracks;
  const trackCount = `${artist.tracks.length} ${artist.tracks.length === 1 ? 'track' : 'tracks'}`;
  const albumCount = artist.albums.length > 0
    ? ` · ${artist.albums.length} ${artist.albums.length === 1 ? 'album' : 'albums'}`
    : '';

  return (
    <Sheet labelledBy="artist-sheet-title" onClose={onClose} size="screen">
      <header
        className="relative isolate overflow-hidden border-b border-[var(--border)] px-4 pb-6 pt-3 text-center sm:px-6"
        style={{
          '--ambient-a': palette.aura,
          '--ambient-b': palette.haze,
          '--ambient-c': palette.depth,
          '--ambient-base': 'var(--bg)',
        } as CSSProperties}
      >
        <div aria-hidden="true" className="og-artwork-ambient" />
        <div className="relative mb-2 flex justify-end">
          <button
            type="button"
            aria-label="Close artist"
            onClick={onClose}
            className="grid size-11 place-items-center rounded-full border border-[var(--border)] bg-[var(--glass-bg)] text-[var(--text)] hover:bg-[var(--hover)]"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="relative mx-auto size-36 overflow-hidden rounded-full shadow-xl ring-2 ring-[var(--border-2)] sm:size-44">
          <MediaArtwork item={artist.artworkItem} shape="circle" monogram={artist.name} seed={artist.name} />
        </div>
        <p className="og-section-label relative mt-3 text-sm text-[var(--accent-music)]">Artist</p>
        <h2 id="artist-sheet-title" className="relative mt-0.5 text-2xl font-semibold tracking-[-0.02em] sm:text-3xl">{artist.name}</h2>
        <p className="relative mt-1 text-sm text-[var(--muted)]">{trackCount}{albumCount}</p>
        <div className="relative mt-4 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            disabled={!onPlay || visibleTracks.length === 0}
            onClick={() => visibleTracks[0] && onPlay?.(visibleTracks[0], visibleTracks)}
            aria-label={`Play all ${artist.name}`}
            className="og-glass-btn inline-flex min-h-11 items-center gap-1.5 rounded-full px-5 text-sm font-semibold text-[var(--bg)] disabled:opacity-40"
          >
            <Play aria-hidden="true" size={15} fill="currentColor" /> Play
          </button>
          {onShuffle && (
            <button
              type="button"
              disabled={visibleTracks.length === 0}
              onClick={() => onShuffle(visibleTracks)}
              aria-label={`Shuffle ${artist.name}`}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[var(--border-2)] bg-[var(--glass-bg)] px-4 text-sm font-medium hover:bg-[var(--hover)] disabled:opacity-40"
            >
              <Shuffle aria-hidden="true" size={15} /> Shuffle
            </button>
          )}
        </div>
      </header>
      <section aria-label={`Songs by ${artist.name}`} className="space-y-3 px-3 pb-6 pt-4 sm:px-5">
        {artist.albums.length > 1 && (
          <div className="chip-scroller -mx-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <div role="group" aria-label="Filter by album" className="flex w-max gap-2">
              <button
                type="button"
                aria-pressed={selectedAlbum === ''}
                onClick={() => setSelectedAlbum('')}
                className={clsx(
                  'min-h-10 shrink-0 rounded-full border px-3 text-xs font-medium',
                  selectedAlbum === ''
                    ? 'border-[var(--accent-music)] bg-[var(--accent-music-soft)] text-[var(--text)]'
                    : 'border-[var(--border)] text-[var(--muted)] hover:bg-[var(--hover)]',
                )}
              >
                All albums
              </button>
              {artist.albums.map((album) => (
                <button
                  key={album}
                  type="button"
                  aria-pressed={selectedAlbum === album}
                  onClick={() => setSelectedAlbum(selectedAlbum === album ? '' : album)}
                  className={clsx(
                    'min-h-10 shrink-0 rounded-full border px-3 text-xs font-medium',
                    selectedAlbum === album
                      ? 'border-[var(--accent-music)] bg-[var(--accent-music-soft)] text-[var(--text)]'
                      : 'border-[var(--border)] text-[var(--muted)] hover:bg-[var(--hover)]',
                  )}
                >
                  {album}
                </button>
              ))}
            </div>
          </div>
        )}
        <ul className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--surface)]">
          {visibleTracks.map((item, index) => {
            const duration = mediaDuration(item);
            const album = metadataText(item, 'album', 'albumTitle');
            const isCurrent = playingEntry?.id === item.id;
            return (
              <li
                key={item.id}
                className={clsx(
                  'flex min-h-16 items-center gap-3 px-3 py-2',
                  isCurrent && 'bg-[var(--accent-music-soft)]/50',
                )}
              >
                <span className="w-5 shrink-0 text-center font-mono text-xs tabular-nums text-[var(--muted)]">
                  {isCurrent ? (
                    <AudioBars playing={isPlaying} className="mx-auto text-[var(--accent-music)]" />
                  ) : (
                    index + 1
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => (onPlay ? onPlay(item, visibleTracks) : onSelect?.(item))}
                  aria-label={`Play ${item.title} by ${artist.name}`}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-md text-left focus-visible:outline focus-visible:outline-[var(--focus-ring-width)] focus-visible:outline-[var(--accent-music)]"
                >
                  <span className="size-11 shrink-0">
                    <MediaArtwork item={item} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{item.title}</span>
                    {album && (
                      <span className="block truncate text-xs text-[var(--muted)]">{album}</span>
                    )}
                  </span>
                </button>
                <span className="shrink-0 font-mono text-xs tabular-nums text-[var(--muted)]">
                  {duration === undefined ? '—' : formatMediaTime(duration)}
                </span>
                {onSelect && (
                  <button
                    type="button"
                    aria-label={`Details for ${item.title}`}
                    onClick={() => onSelect(item)}
                    className="grid size-10 shrink-0 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--text)]"
                  >
                    <Info size={16} aria-hidden="true" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </Sheet>
  );
}
