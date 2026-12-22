import { Check, Play, X } from 'lucide-react';
import type { OgItem } from '../../types/OgItem';
import type { MovieSeries } from '../../services/movieSeries';
import { Sheet } from '../ui/Sheet';
import { MediaArtwork } from '../../modules/media/MediaArtwork';
import { formatMediaTime, mediaDuration } from '../../modules/media/metadata';
import { statsLine } from '../../services/movies';

interface SeriesSheetProps {
  series: MovieSeries;
  onClose: () => void;
  onPlay?: (item: OgItem, queue: OgItem[]) => void;
  onSelect?: (item: OgItem) => void;
}

/** Streaming-style series page: circular portrait, then every episode in a full sheet. */
export function SeriesSheet({ series, onClose, onPlay, onSelect }: SeriesSheetProps) {
  const episodeCount = `${series.episodes.length} ${series.episodes.length === 1 ? 'episode' : 'episodes'}`;
  const seasonCount = series.seasons.length > 0
    ? ` · ${series.seasons.length} ${series.seasons.length === 1 ? 'season' : 'seasons'}`
    : '';
  return (
    <Sheet labelledBy="series-sheet-title" onClose={onClose} size="screen">
      <header className="relative overflow-hidden border-b border-[var(--border)] px-4 pb-6 pt-3 text-center sm:px-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{ background: 'radial-gradient(120% 90% at 50% 0%, var(--accent-movies-soft), transparent 70%)' }}
        />
        <div className="relative mb-2 flex justify-end">
          <button
            type="button"
            aria-label="Close series"
            onClick={onClose}
            className="grid size-11 place-items-center rounded-full text-[var(--muted)] hover:bg-[var(--hover)]"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="relative mx-auto size-36 overflow-hidden rounded-full shadow-xl ring-2 ring-[var(--border)] sm:size-44">
          <MediaArtwork item={series.artworkItem} shape="circle" monogram={series.name} seed={series.name} />
        </div>
        <p className="og-section-label relative mt-3 text-sm text-[var(--accent-movies)]">Series</p>
        <h2 id="series-sheet-title" className="relative mt-0.5 text-2xl font-semibold">{series.name}</h2>
        <p className="relative mt-1 text-sm text-[var(--muted)]">{episodeCount}{seasonCount}</p>
        <div className="relative mt-4 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            disabled={!onPlay}
            onClick={() => onPlay?.(series.episodes[0], series.episodes)}
            aria-label={`Play all ${series.name}`}
            className="og-glass-btn inline-flex min-h-11 items-center gap-1.5 rounded-full px-5 text-sm font-semibold text-[var(--bg)] disabled:opacity-40"
          >
            <Play aria-hidden="true" size={15} fill="currentColor" /> Play
          </button>
        </div>
      </header>
      <section aria-label={`Episodes of ${series.name}`} className="px-3 pb-6 pt-3 sm:px-5">
        <ul className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--surface)]">
          {series.episodes.map((item, index) => {
            const duration = mediaDuration(item);
            const season = item.metadata.season;
            const episode = item.metadata.episode;
            const label = [
              typeof season === 'number' || typeof season === 'string' ? `S${season}` : undefined,
              typeof episode === 'number' || typeof episode === 'string' ? `E${episode}` : undefined,
            ].filter(Boolean).join(' · ');
            const watched = item.metadata.watched === true;
            return (
              <li key={item.id} className="flex min-h-16 items-center gap-3 px-3 py-2">
                <span className="w-5 shrink-0 text-center font-mono text-xs tabular-nums text-[var(--muted)]">{index + 1}</span>
                <button
                  type="button"
                  onClick={() => (onPlay ? onPlay(item, series.episodes) : onSelect?.(item))}
                  aria-label={`Play ${item.title} from ${series.name}`}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-md text-left focus-visible:outline focus-visible:outline-[var(--focus-ring-width)] focus-visible:outline-[var(--accent-movies)]"
                >
                  <span className="h-11 w-8 shrink-0">
                    <MediaArtwork item={item} shape="poster" />
                  </span>
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-medium">{item.title}</span>
                      {watched && <Check aria-label="Watched" size={12} className="shrink-0 text-[var(--accent-movies)]" />}
                    </span>
                    <span className="block truncate text-xs text-[var(--muted)]">{label || statsLine(item) || 'Episode'}</span>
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
