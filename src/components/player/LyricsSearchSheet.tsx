import { useEffect, useRef, useState } from 'react';
import { Check, Loader2, Search, X } from 'lucide-react';
import { clsx } from 'clsx';
import { Sheet } from '../ui/Sheet';
import {
  lyricsResultText,
  lyricsSearchQuery,
  searchLyricsOnline,
  type LyricsSearchResult,
} from '../../services/lyricsSearch';
import { formatMediaTime } from '../../modules/media/metadata';
import { useLookupStore } from '../../store/useLookupStore';
import { LookupDisabledError } from '../../services/remoteLookup';

interface LyricsSearchSheetProps {
  title: string;
  artist: string;
  onClose: () => void;
  /** Text chosen by the user (LRC keeps its timing). */
  onApply: (text: string, synced: boolean) => void;
}

/**
 * Search every lyrics catalog from inside OG, read the match list, and keep the one that is
 * right. Synced sheets are marked, so it is obvious which ones will scroll
 * with the music.
 */
export function LyricsSearchSheet({ title, artist, onClose, onApply }: LyricsSearchSheetProps) {
  const [query, setQuery] = useState(() => lyricsSearchQuery(title, artist));
  const [results, setResults] = useState<LyricsSearchResult[] | null>(null);
  const [searching, setSearching] = useState(false);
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
      const found = await searchLyricsOnline(term, artist);
      if (requestId.current !== id) return;
      setResults(found);
    } catch (cause) {
      if (requestId.current !== id) return;
      setResults([]);
      setError(
        cause instanceof LookupDisabledError
          ? 'Online lookups are off. Turn them on in Settings → Online lookup.'
          : cause instanceof Error
            ? cause.message
            : 'The lyrics search could not run.',
      );
    } finally {
      if (requestId.current === id) setSearching(false);
    }
  };

  useEffect(() => {
    if (!onlineLookup) {
      setError('Online lookups are off. Turn them on in Settings → Online lookup.');
      setResults([]);
      return;
    }
    void runSearch(query);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onlineLookup]);

  const use = (result: LyricsSearchResult) => {
    const text = lyricsResultText(result);
    if (!text) return;
    onApply(text, Boolean(result.synced));
    onClose();
  };

  return (
    <Sheet labelledBy="lyrics-search-title" size="full" onClose={onClose}>
      <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-4 sm:px-6">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Lyrics</p>
          <h2 id="lyrics-search-title" className="mt-0.5 truncate text-xl font-semibold">
            Find lyrics
          </h2>
          <p className="mt-1 truncate text-sm text-[var(--muted)]">
            {[title, artist].filter(Boolean).join(' · ') || 'This track'}
          </p>
        </div>
        <button
          type="button"
          aria-label="Close lyrics search"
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
          void runSearch(query);
        }}
      >
        <label className="flex min-h-12 min-w-0 flex-1 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3">
          <Search size={16} aria-hidden="true" className="shrink-0 text-[var(--muted)]" />
          <span className="sr-only">Search for lyrics</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Song and artist"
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

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-6 sm:px-4">
        {error && <p role="alert" className="mx-2 mb-3 rounded-xl bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]">{error}</p>}
        {searching && (
          <div role="status" className="space-y-2 px-2">
            <span className="sr-only">Searching for lyrics…</span>
            {[0, 1, 2, 3].map((index) => (
              <div key={index} aria-hidden="true" className="h-16 animate-pulse rounded-xl bg-[var(--surface)]" />
            ))}
          </div>
        )}
        {!searching && results && results.length === 0 && !error && (
          <p className="px-3 py-12 text-center text-sm text-[var(--muted)]">No lyrics matched that search. Try fewer words.</p>
        )}
        {!searching && results && results.length > 0 && (
          <ul className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--surface)]">
            {results.map((result) => (
              <li key={`${result.id}-${result.title}`}>
                <button
                  type="button"
                  onClick={() => use(result)}
                  className="flex min-h-16 w-full items-center gap-3 px-3 py-2 text-left hover:bg-[var(--hover)]"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{result.title}</span>
                    <span className="block truncate text-xs text-[var(--muted)]">
                      {[result.artist, result.album].filter(Boolean).join(' · ') || 'Unknown artist'}
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] text-[var(--muted-2)]">
                      {(result.synced ?? result.plain ?? '').split('\n').find((line) => line.trim())?.slice(0, 90) ?? ''}
                    </span>
                    <span className="mt-0.5 block text-[9px] uppercase tracking-wide text-[var(--muted-2)]">{result.provider}</span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <span
                      className={clsx(
                        'rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide',
                        result.synced
                          ? 'bg-[var(--accent-music-soft)] text-[var(--accent-ink)]'
                          : 'bg-[var(--surface-2)] text-[var(--muted)]',
                      )}
                    >
                      {result.synced ? 'Synced' : 'Plain'}
                    </span>
                    {result.durationMs > 0 && (
                      <span className="font-mono text-[10px] tabular-nums text-[var(--muted)]">{formatMediaTime(result.durationMs / 1000)}</span>
                    )}
                  </span>
                  <Check size={16} aria-hidden="true" className="shrink-0 text-[var(--accent-ink)]" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {searching && <Loader2 size={0} className="hidden" aria-hidden="true" />}
        <p className="mt-4 px-3 text-[11px] leading-relaxed text-[var(--muted-2)]">
          Lyrics come from LRCLIB and lyrics.ovh only when you search, then are saved on this device. OG never uploads your files.
        </p>
      </div>
    </Sheet>
  );
}
