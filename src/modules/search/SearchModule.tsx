import { clsx } from 'clsx';
import { ChevronRight, Clapperboard, FileText, Image, Music2, Search, StickyNote, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { EmptyState } from '../../components/ui/EmptyState';
import { LibraryIndex } from '../../services/libraryIndex';
import type { ItemKind, OgItem } from '../../types/OgItem';

interface SearchModuleProps {
  items: OgItem[];
  loading?: boolean;
  onOpen?: (item: OgItem) => void;
  className?: string;
}

const KIND_ORDER: ItemKind[] = ['note', 'document', 'audio', 'video', 'image', 'archive'];
const KIND_LABELS: Record<ItemKind, string> = {
  note: 'Notes',
  document: 'Documents',
  audio: 'Audio',
  video: 'Video',
  image: 'Images',
  archive: 'Archives',
};

const sharedIndex = new LibraryIndex();

const KIND_ICON: Record<ItemKind, LucideIcon> = {
  note: StickyNote,
  document: FileText,
  audio: Music2,
  video: Clapperboard,
  image: Image,
  archive: FileText,
};

export function SearchModule({ items, loading = false, onOpen, className }: SearchModuleProps) {
  const [query, setQuery] = useState('');
  // One index for the whole session, not one per visit: opening Search used to
  // re-tokenize every note body and lyric sheet because the index was built
  // inside the component. It is brought up to date incrementally instead, so
  // reopening the screen is instant and a progress save touches one item.
  const index = useMemo(() => {
    // Vault items must never surface in global search — the vault promises
    // its contents are hidden from every other surface, including this one.
    sharedIndex.sync(items.filter((item) => !item.flags.vault));
    return sharedIndex;
  }, [items]);
  const results = useMemo(() => (query.trim() ? index.search(query) : null), [index, query]);
  const groups = KIND_ORDER.flatMap((kind) => {
    const group = results?.groups[kind];
    return group ? [{ kind, ...group }] : [];
  });
  const recent = useMemo(
    () =>
      [...items]
        .filter((item) =>
          !item.flags.hidden && !item.flags.vault && !item.collections.includes('OG Trash') && !(item.kind === 'note' && typeof item.metadata.deletedAt === 'number'),
        )
        .sort((a, b) => b.modifiedAt - a.modifiedAt)
        .slice(0, 6),
    [items],
  );

  const renderRow = (item: OgItem) => {
    const Icon = KIND_ICON[item.kind];
    const interactive = Boolean(onOpen);
    const Tag = interactive ? 'button' : 'div';
    return (
      <Tag
        key={item.id}
        {...(interactive
          ? {
              type: 'button' as const,
              onClick: () => onOpen?.(item),
              'aria-label': `Open ${item.title || 'untitled item'}`,
            }
          : {})}
        className={clsx(
          'flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left',
          interactive && 'transition-colors hover:bg-[var(--hover)]',
        )}
      >
        <Icon aria-hidden="true" size={17} className="shrink-0 text-[var(--muted)]" />
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{item.title || 'Untitled'}</span>
        <span className="shrink-0 text-xs capitalize text-[var(--muted)]">{item.kind}</span>
        {interactive && <ChevronRight aria-hidden="true" size={15} className="shrink-0 text-[var(--muted-2)]" />}
      </Tag>
    );
  };

  return (
    <section
      aria-busy={loading}
      className={clsx('flex h-full min-h-0 flex-col bg-[var(--bg)] text-[var(--text)]', className)}
    >
      <header className="flex flex-none items-center gap-3 border-b border-[var(--border)] px-4 py-2.5">
        <Search aria-hidden size={18} className="shrink-0 text-[var(--muted)]" />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label="Search library"
          placeholder="Search titles, tags, or kinds…"
          autoFocus
          className="h-11 min-w-0 flex-1 bg-transparent text-base text-[var(--text)] outline-none placeholder:text-[var(--muted-2)]"
        />
        {query && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => setQuery('')}
            className="flex size-11 shrink-0 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--text)]"
          >
            <X aria-hidden size={16} />
          </button>
        )}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-[calc(var(--space-16)+var(--space-10)+var(--safe-area-bottom))] pt-4">
        <p className="sr-only" aria-live="polite" aria-atomic="true">
          {loading ? 'Loading library' : results ? `${results.total} ${results.total === 1 ? 'result' : 'results'}` : ''}
        </p>

        {loading ? (
          <p className="py-8 text-center text-sm text-[var(--muted)]">Loading library…</p>
        ) : !results ? (
          <div className="space-y-6">
            <EmptyState
              icon={Search}
              art="search"
              title="Search everything"
              description="Find notes, files, music and films by title, tag or kind."
              className="pb-2"
            />
            {recent.length > 0 && (
              <section aria-labelledby="recent-search-heading" className="space-y-3">
                <h2 id="recent-search-heading" className="text-base font-semibold">
                  Recently added
                </h2>
                <ul className="og-stagger divide-y divide-[var(--border)] overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
                  {recent.map((item) => (
                    <li key={item.id}>{renderRow(item)}</li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        ) : results.total === 0 ? (
          <EmptyState
            icon={Search}
            title={`No results for “${query.trim()}”`}
            description="Try a shorter word, a tag name, or a kind such as note or video."
          />
        ) : (
          <div className="space-y-6">
            {groups.map(({ kind, count, items: groupItems }) => (
              <section key={kind} aria-label={`${KIND_LABELS[kind]} results`}>
                <h2 className="mb-2 font-mono text-xs font-medium uppercase tracking-wide text-[var(--muted)]">
                  {KIND_LABELS[kind]} · {count}
                </h2>
                <ul className="divide-y divide-[var(--border)] overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
                  {groupItems.map((item) => (
                    <li key={item.id}>{renderRow(item)}</li>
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
