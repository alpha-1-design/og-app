import { useEffect, useRef, useState } from 'react';
import { Check, ImageOff, Loader2, Search, Trash2, X } from 'lucide-react';
import { clsx } from 'clsx';
import type { OgItem } from '../../types/OgItem';
import { Sheet } from '../ui/Sheet';
import {
  coverArtSearchQuery,
  coverArtTargetFor,
  coverArtToDataUrl,
  hasCustomArtwork,
  searchCoverArt,
  withoutCustomArtwork,
  withCustomArtwork,
  type CoverArtResult,
} from '../../services/coverArtLookup';
import { useLookupStore } from '../../store/useLookupStore';
import { LookupDisabledError } from '../../services/remoteLookup';

interface CoverArtSheetProps {
  item: OgItem;
  onClose: () => void;
  /** The saved item, already written to the library. */
  onApplied: (item: OgItem) => void;
  onSave: (item: OgItem) => Promise<void>;
}

/**
 * In-app artwork picker: OG searches, shows the covers, and the one the user
 * taps is downloaded, shrunk and stored on the item itself, so it survives
 * restarts and works offline until it is changed or removed.
 */
export function CoverArtSheet({ item, onClose, onApplied, onSave }: CoverArtSheetProps) {
  const kind = item.kind === 'video' ? 'Film poster' : 'Album cover';
  const [query, setQuery] = useState(() => coverArtSearchQuery(item));
  const [results, setResults] = useState<CoverArtResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [applying, setApplying] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const onlineLookup = useLookupStore((state) => state.onlineLookup);
  const requestId = useRef(0);

  const runSearch = async (term: string) => {
    const id = requestId.current + 1;
    requestId.current = id;
    setSearching(true);
    setError(null);
    setResults(null);
    try {
      let found = await searchCoverArt(term, coverArtTargetFor(item));
      // Album tags are often wrong while the track title is right; retry once
      // with the title before telling the user nothing exists.
      if (found.length === 0 && item.title.trim() && item.title.trim().toLowerCase() !== term.toLowerCase()) {
        found = await searchCoverArt(item.title, coverArtTargetFor(item));
      }
      if (requestId.current !== id) return;
      setResults(found);
      if (found.length === 0) setNotice('No artwork found. Try the album name or fewer words.');
    } catch (cause) {
      if (requestId.current !== id) return;
      setResults([]);
      setError(
        cause instanceof LookupDisabledError
          ? 'Online lookups are off. Turn them on in Settings → Online lookup.'
          : cause instanceof Error
            ? cause.message
            : 'The search could not run.',
      );
    } finally {
      if (requestId.current === id) setSearching(false);
    }
  };

  // Opening the picker searches immediately with the track's own details.
  useEffect(() => {
    if (!onlineLookup) {
      setError('Online lookups are off. Turn them on in Settings → Online lookup.');
      setResults([]);
      return;
    }
    void runSearch(query);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onlineLookup]);

  const apply = async (result: CoverArtResult) => {
    setApplying(result.id);
    setError(null);
    try {
      const artwork = await coverArtToDataUrl(result.artworkUrl);
      const updated = withCustomArtwork(item, artwork);
      await onSave(updated);
      onApplied(updated);
      setNotice('Cover saved to this item.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The cover could not be saved.');
    } finally {
      setApplying(null);
    }
  };

  const reset = async () => {
    setApplying('reset');
    setError(null);
    try {
      const updated = withoutCustomArtwork(item);
      await onSave(updated);
      onApplied(updated);
      setNotice('Back to the item’s own artwork.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The cover could not be removed.');
    } finally {
      setApplying(null);
    }
  };

  return (
    <Sheet labelledBy="cover-art-title" size="full" onClose={onClose}>
      <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-4 sm:px-6">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">{kind}</p>
          <h2 id="cover-art-title" className="mt-0.5 truncate text-xl font-semibold">
            Choose artwork
          </h2>
          <p className="mt-1 truncate text-sm text-[var(--muted)]">{item.title}</p>
        </div>
        <button
          type="button"
          aria-label="Close artwork picker"
          onClick={onClose}
          className="grid size-11 shrink-0 place-items-center rounded-xl text-[var(--muted)] hover:bg-[var(--hover)]"
        >
          <X size={18} />
        </button>
      </div>

      <form
        className="flex gap-2 px-5 pb-3 sm:px-6"
        onSubmit={(event) => {
          event.preventDefault();
          setNotice(null);
          void runSearch(query);
        }}
      >
        <label className="flex min-h-12 min-w-0 flex-1 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3">
          <Search size={16} aria-hidden="true" className="shrink-0 text-[var(--muted)]" />
          <span className="sr-only">Search for cover art</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Album, artist or film"
            className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[var(--muted-2)]"
          />
        </label>
        <button
          type="submit"
          disabled={searching || !query.trim()}
          className="min-h-12 rounded-xl og-glass-btn px-4 text-sm font-semibold text-[var(--bg)] disabled:opacity-50"
        >
          {searching ? 'Searching…' : 'Search'}
        </button>
      </form>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6 sm:px-6">
        {notice && <p role="status" className="mb-3 rounded-xl bg-[var(--surface-2)] px-3 py-2 text-xs text-[var(--muted)]">{notice}</p>}
        {error && <p role="alert" className="mb-3 rounded-xl bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]">{error}</p>}

        {searching && (
          <div role="status" className="grid grid-cols-3 gap-3 sm:grid-cols-4">
            <span className="sr-only">Searching for artwork…</span>
            {[0, 1, 2, 3, 4, 5].map((index) => (
              <div key={index} aria-hidden="true" className="aspect-square animate-pulse rounded-xl bg-[var(--surface-2)]" />
            ))}
          </div>
        )}

        {!searching && results && results.length > 0 && (
          <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-5">
            {results.map((result) => (
              <li key={result.id} className="min-w-0">
                <button
                  type="button"
                  onClick={() => void apply(result)}
                  disabled={applying !== null}
                  aria-label={`Use ${result.title} artwork`}
                  className={clsx(
                    'group relative block w-full overflow-hidden rounded-xl border text-left transition-colors',
                    'border-[var(--border)] hover:border-[var(--accent-ink)] focus-visible:outline focus-visible:outline-[var(--focus-ring-width)] focus-visible:outline-[var(--accent-ink)]',
                  )}
                >
                  <span className="block aspect-square overflow-hidden bg-[var(--surface-2)]">
                    {/* Previews are the service's small thumbnails. */}
                    <img
                      src={result.thumbnailUrl}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  </span>
                  {applying === result.id && (
                    <span className="absolute inset-0 grid place-items-center bg-black/55 text-white">
                      <Loader2 size={22} className="animate-spin" aria-hidden="true" />
                    </span>
                  )}
                  <span className="block p-2">
                    <span className="block truncate text-[11px] font-medium">{result.title}</span>
                    {result.subtitle && <span className="block truncate text-[10px] text-[var(--muted)]">{result.subtitle}</span>}
                    {result.source && <span className="block truncate text-[9px] uppercase tracking-wide text-[var(--muted-2)]">{result.source}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {!searching && results && results.length === 0 && !error && (
          <div className="grid place-items-center py-14 text-center">
            <ImageOff size={26} aria-hidden="true" className="text-[var(--muted-2)]" />
            <p className="mt-3 text-sm font-medium">Nothing found for “{query}”</p>
            <p className="mt-1 max-w-xs text-xs text-[var(--muted)]">Try the album name, the artist, or a shorter film title.</p>
          </div>
        )}

        <div className="mt-6 border-t border-[var(--border)] pt-4">
          {hasCustomArtwork(item) ? (
            <div className="flex items-center gap-2 text-xs text-[var(--muted)]">
              <Check size={14} aria-hidden="true" className="text-[var(--accent-ink)]" />
              This item uses artwork you picked.
              <button
                type="button"
                onClick={() => void reset()}
                disabled={applying !== null}
                className="ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 text-xs font-medium text-[var(--danger)] hover:bg-[var(--danger-soft)]"
              >
                <Trash2 size={13} aria-hidden="true" /> Remove cover
              </button>
            </div>
          ) : (
            <p className="text-[11px] leading-relaxed text-[var(--muted-2)]">
              Artwork you pick is saved inside OG on this device. The audio or video file itself is never modified.
            </p>
          )}
        </div>
      </div>
    </Sheet>
  );
}
