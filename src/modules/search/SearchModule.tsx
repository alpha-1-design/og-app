import { clsx } from 'clsx';
import { Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { LibraryIndex } from '../../services/libraryIndex';
import type { ItemKind, OgItem } from '../../types/OgItem';

interface SearchModuleProps {
  items: OgItem[];
  loading?: boolean;
  className?: string;
}

const KIND_ORDER: ItemKind[] = ['note', 'document', 'audio', 'video', 'image'];
const KIND_LABELS: Record<ItemKind, string> = {
  note: 'Notes',
  document: 'Documents',
  audio: 'Audio',
  video: 'Video',
  image: 'Images',
  archive: 'Archives',
};

export function SearchModule({ items, loading = false, className }: SearchModuleProps) {
  const [query, setQuery] = useState('');
  const index = useMemo(() => {
    const next = new LibraryIndex();
    next.addAll(items);
    return next;
  }, [items]);
  const results = useMemo(() => (query.trim() ? index.search(query) : null), [index, query]);
  const groups = KIND_ORDER.flatMap((kind) => {
    const group = results?.groups[kind];
    return group ? [{ kind, ...group }] : [];
  });

  return (
    <section
      aria-busy={loading}
      className={clsx('flex h-full min-h-0 flex-col bg-[var(--bg)] text-[var(--text)]', className)}
    >
      <header className="flex flex-none items-center gap-3 border-b border-[var(--border)] px-4 py-3">
        <Search aria-hidden size={18} className="text-[var(--muted)]" />
        <input
          type="text"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label="Search library"
          placeholder="Search titles, tags, or kinds…"
          className="min-w-0 flex-1 bg-transparent text-base text-[var(--text)] outline-none placeholder:text-[var(--muted-2)]"
        />
        {query && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => setQuery('')}
            className="flex h-9 w-9 items-center justify-center rounded-md text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--text)]"
          >
            <X aria-hidden size={16} />
          </button>
        )}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <p className="sr-only" aria-live="polite" aria-atomic="true">
          {loading
            ? 'Loading library'
            : results
              ? `${results.total} ${results.total === 1 ? 'result' : 'results'}`
              : ''}
        </p>
        {loading ? (
          <p className="py-8 text-center text-sm text-[var(--muted)]">Loading library…</p>
        ) : !results ? (
          <p className="py-8 text-center text-sm text-[var(--muted)]">
            Search your library by title, tag, or kind.
          </p>
        ) : results.total === 0 ? (
          <p className="py-8 text-center text-sm text-[var(--muted)]">
            No results for “{query.trim()}”. Try another search.
          </p>
        ) : (
          <div className="space-y-5">
            {groups.map(({ kind, count, items: groupItems }) => (
              <section key={kind} aria-label={`${KIND_LABELS[kind]} results`}>
                <h2 className="mb-2 font-mono text-xs font-medium uppercase tracking-wide text-[var(--muted)]">
                  {KIND_LABELS[kind]} · {count}
                </h2>
                <ul className="space-y-1">
                  {groupItems.map((item) => (
                    <li
                      key={item.id}
                      className="flex min-h-11 items-center justify-between gap-3 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
                    >
                      <span className="min-w-0 truncate text-sm font-medium">{item.title}</span>
                      <span className="flex-none rounded-full bg-[var(--surface-2)] px-2 py-0.5 text-xs capitalize text-[var(--muted)]">
                        {item.kind}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
