import { clsx } from 'clsx';
import {
  ChevronDown,
  ChevronRight,
  Import,
  PenLine,
  Plus,
  Zap,
  Search,
  SlidersHorizontal,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import { useRef, useState, type RefObject } from 'react';
import type { OgItem } from '../../types/OgItem';
import type { NoteSort } from '../../modules/notes/notes.types';
import { SORT_OPTIONS } from '../../modules/notes/constants';
import { EmptyState } from './EmptyState';
import { IconButton } from './IconButton';
import { NoteRow } from './NoteRow';
import { TagChip } from './TagChip';

interface NotesListProps {
  items: OgItem[];
  pinned: OgItem[];
  query: string;
  sort: NoteSort;
  filter: 'all' | 'trash';
  selectedId: string | null;
  selection: Set<string>;
  loading: boolean;
  trashCount: number;
  tagCounts: Array<{ tag: string; count: number }>;
  tagFilter: string | null;
  isFiltering: boolean;
  pinnedOpen: boolean;
  suggestedTags: string[];
  searchInputRef: RefObject<HTMLInputElement | null>;
  onQueryChange: (query: string) => void;
  onSortChange: (sort: NoteSort) => void;
  onSelect: (item: OgItem) => void;
  onTogglePin: (item: OgItem) => void;
  onDelete: (item: OgItem) => void;
  onRestore: (item: OgItem) => void;
  onDestroy: (item: OgItem) => void;
  onToggleSelect: (item: OgItem) => void;
  onNewNote: () => void;
  onNewSketch?: () => void;
  onCapture: () => void;
  onImport: (files: FileList) => void;
  onFilterChange: (filter: 'all' | 'trash') => void;
  onTagFilter: (tag: string | null) => void;
  onClearSearch: () => void;
  onCreateFromQuery: () => void;
  onBulkPin: (pinned: boolean) => void;
  onBulkDelete: () => void;
  onClearSelection: () => void;
  onTogglePinned: () => void;
}

function SkeletonRows() {
  return (
    <div aria-hidden className="px-4 py-2">
      {Array.from({ length: 7 }, (_, index) => (
        <div key={index} className="flex items-start gap-3 border-b border-[var(--og-border)] py-2.5">
          <div className="h-4 w-4 flex-none animate-pulse rounded-[var(--r-sm)] bg-[var(--og-surface-2)]" />
          <div className="flex-1">
            <div className="h-3 w-2/5 animate-pulse rounded bg-[var(--og-surface-2)]" />
            <div className="mt-2 h-2.5 w-4/5 animate-pulse rounded bg-[var(--og-surface-2)]" />
            <div className="mt-1.5 h-2.5 w-3/5 animate-pulse rounded bg-[var(--og-surface-2)]" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function NotesList({
  items,
  pinned,
  query,
  sort,
  filter,
  selectedId,
  selection,
  loading,
  trashCount,
  tagCounts,
  tagFilter,
  isFiltering,
  pinnedOpen,
  suggestedTags,
  searchInputRef,
  onQueryChange,
  onSortChange,
  onSelect,
  onTogglePin,
  onDelete,
  onRestore,
  onDestroy,
  onToggleSelect,
  onNewNote,
  onNewSketch,
  onCapture,
  onImport,
  onFilterChange,
  onTagFilter,
  onClearSearch,
  onCreateFromQuery,
  onBulkPin,
  onBulkDelete,
  onClearSelection,
  onTogglePinned,
}: NotesListProps) {
  const [sortOpen, setSortOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const selectionMode = selection.size > 0;
  const flat = isFiltering || pinned.length === 0;

  const renderRow = (item: OgItem) => (
    <NoteRow
      key={item.id}
      item={item}
      query={query}
      selected={selectedId === item.id}
      bulkSelected={selection.has(item.id)}
      selectionMode={selectionMode}
      trash={filter === 'trash'}
      onOpen={() => onSelect(item)}
      onTogglePin={() => onTogglePin(item)}
      onDelete={() => onDelete(item)}
      onRestore={() => onRestore(item)}
      onDestroy={() => onDestroy(item)}
      onToggleSelect={() => onToggleSelect(item)}
    />
  );

  return (
    <div className="relative flex h-full flex-col bg-[var(--og-bg)]">
      <div className="flex flex-none flex-col gap-2 border-b border-[var(--og-border)] px-4 pb-3 pt-3">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--og-muted-2)]" />
            <input
              ref={searchInputRef}
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  onClearSearch();
                  event.currentTarget.blur();
                }
              }}
              placeholder="Search notes… #tag · @todo · is:pinned"
              aria-label="Search notes"
              className="w-full rounded-[var(--r-md)] border border-[var(--og-border)] bg-[var(--og-surface)] py-2 pl-9 pr-9 text-sm text-[var(--og-text)] outline-none placeholder:text-[var(--og-muted-2)] focus:border-[var(--og-accent)] sm:pr-14"
            />
            {query ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={onClearSearch}
                className="absolute right-0 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full text-[var(--og-muted)] hover:text-[var(--og-text)]"
              >
                <X size={14} />
              </button>
            ) : (
              <kbd className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded border border-[var(--og-border)] bg-[var(--og-surface-2)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--og-muted-2)] sm:block">
                ⌘K
              </kbd>
            )}
          </div>
          <IconButton label="New note" icon={<Plus size={18} />} onClick={onNewNote} active />
          {onNewSketch && <IconButton label="New sketch" icon={<PenLine size={17} />} onClick={onNewSketch} />}
          <div className="relative">
            <IconButton
              label="Sort notes"
              icon={<SlidersHorizontal size={16} />}
              onClick={() => setSortOpen((open) => !open)}
            />
            {sortOpen && (
              <>
                <button
                  type="button"
                  aria-label="Close sort menu"
                  className="fixed inset-0 z-10 cursor-default"
                  onClick={() => setSortOpen(false)}
                />
                <div className="og-pop absolute right-0 z-20 mt-1 w-40 overflow-hidden rounded-[var(--r-md)] border border-[var(--og-border)] bg-[var(--og-surface)] py-1 shadow-[var(--og-shadow)]">
                  <div className="px-4 py-1 font-mono text-[10px] uppercase tracking-wide text-[var(--og-muted-2)]">
                    Sort
                  </div>
                  {SORT_OPTIONS.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => {
                        onSortChange(option.id);
                        setSortOpen(false);
                      }}
                      className={clsx(
                        'flex w-full items-center justify-between px-4 py-1.5 text-left text-sm',
                        sort === option.id
                          ? 'text-[var(--og-accent)]'
                          : 'text-[var(--og-text-2)] hover:bg-[var(--og-hover)]',
                      )}
                    >
                      {option.label}
                      {sort === option.id && <span aria-hidden>✓</span>}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onFilterChange('all')}
            className={clsx(
              'rounded-[var(--r-full)] border px-2.5 py-1 text-xs transition-colors',
              filter === 'all' && !tagFilter
                ? 'border-[var(--og-accent)] bg-[var(--og-accent-soft)] text-[var(--og-accent-ink)]'
                : 'border-[var(--og-border)] text-[var(--og-muted)] hover:text-[var(--og-text)]',
            )}
          >
            All notes
          </button>
          <button
            type="button"
            onClick={() => onFilterChange('trash')}
            className={clsx(
              'rounded-[var(--r-full)] border px-2.5 py-1 text-xs transition-colors',
              filter === 'trash'
                ? 'border-[var(--og-accent)] bg-[var(--og-accent-soft)] text-[var(--og-accent-ink)]'
                : 'border-[var(--og-border)] text-[var(--og-muted)] hover:text-[var(--og-text)]',
            )}
          >
            Trash{trashCount > 0 ? ` · ${trashCount}` : ''}
          </button>
          {tagFilter && tagFilter !== '__trash__' && (
            <TagChip tag={tagFilter} active onRemove={() => onTagFilter(null)} title="Remove tag filter" />
          )}
        </div>

        {tagCounts.length > 0 && (
          <div className="flex gap-1.5 overflow-x-auto pb-0.5">
            {tagCounts.slice(0, 12).map(({ tag, count }) => (
              <TagChip
                key={tag}
                tag={tag}
                count={count}
                active={tagFilter === tag}
                onClick={() => onTagFilter(tagFilter === tag ? null : tag)}
                title={`Filter by #${tag}`}
              />
            ))}
          </div>
        )}
      </div>

      {selectionMode && (
        <div className="flex flex-none items-center gap-2 border-b border-[var(--og-border)] bg-[var(--og-accent-soft)] px-4 py-2 text-sm">
          <span className="font-medium text-[var(--og-accent-ink)]">{selection.size} selected</span>
          <div className="ml-auto flex items-center gap-1">
            <IconButton label="Pin selected" icon={<span className="text-xs font-semibold">Pin</span>} size="sm" onClick={() => onBulkPin(true)} />
            <IconButton label="Unpin selected" icon={<span className="text-xs font-semibold">Unpin</span>} size="sm" onClick={() => onBulkPin(false)} />
            <IconButton label="Delete selected" icon={<Trash2 size={15} />} size="sm" danger onClick={onBulkDelete} />
            <IconButton label="Clear selection" icon={<X size={15} />} size="sm" onClick={onClearSelection} />
          </div>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto">
        {loading ? (
          <SkeletonRows />
        ) : filter === 'trash' ? (
          trashCount === 0 ? (
            <EmptyState
              compact
              icon={<Trash2 size={22} />}
              title="Trash is empty"
              body="Notes stay here for 30 days before they are gone."
            />
          ) : (
            items.map(renderRow)
          )
        ) : isFiltering && items.length === 0 ? (
          <EmptyState
            compact
            icon={<Search size={22} />}
            title={`No notes match “${query || `#${tagFilter}`}”`}
            body="Try a different term or clear search."
          >
            <button type="button" className="btn-secondary" onClick={onClearSearch}>
              Clear search
            </button>
            {query && (
              <button type="button" className="btn-primary" onClick={onCreateFromQuery}>
                Create note “{query}”
              </button>
            )}
            {suggestedTags.length > 0 && (
              <div className="mt-1 flex flex-wrap justify-center gap-1.5">
                {suggestedTags.map((tag) => (
                  <TagChip key={tag} tag={tag} onClick={() => onTagFilter(tag)} />
                ))}
              </div>
            )}
          </EmptyState>
        ) : items.length === 0 && pinned.length === 0 ? (
          <EmptyState
            icon={<StickyNote size={26} />}
            title="No notes yet"
            body="Captures from the widget and share sheet land here."
          >
            <button type="button" className="btn-primary" onClick={onNewNote}>
              New note
            </button>
            <button type="button" className="btn-secondary" onClick={() => fileRef.current?.click()}>
              <Import size={14} /> Import Markdown
            </button>
          </EmptyState>
        ) : (
          <>
            {flat ? (
              items.map(renderRow)
            ) : (
              <>
                <div className="flex items-center gap-1 px-4 pb-1 pt-2">
                  <button
                    type="button"
                    onClick={onTogglePinned}
                    aria-expanded={pinnedOpen}
                    className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--og-muted)] hover:text-[var(--og-text)]"
                  >
                    {pinnedOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                    Pinned · {pinned.length}
                  </button>
                </div>
                {pinnedOpen && pinned.map(renderRow)}
                {items.map(renderRow)}
              </>
            )}
            {tagCounts.length === 0 && !isFiltering && (
              <p className="px-4 py-6 text-center text-xs text-[var(--og-muted-2)]">
                Tags you use will appear here · Type # anywhere in a note
              </p>
            )}
          </>
        )}
      </div>

      <button
        type="button"
        aria-label="Quick capture"
        onClick={onCapture}
        className="absolute bottom-4 right-4 flex h-12 w-12 items-center justify-center rounded-full border border-[var(--og-border)] bg-[var(--og-surface)] text-[var(--og-accent-ink)] shadow-[var(--og-shadow)] transition-transform hover:scale-105 active:scale-95"
      >
        <Zap size={20} />
      </button>

      <input
        ref={fileRef}
        type="file"
        multiple
        accept=".md,.markdown,.txt,text/plain,text/markdown"
        className="hidden"
        onChange={(event) => {
          if (event.target.files?.length) onImport(event.target.files);
          event.target.value = '';
        }}
      />
    </div>
  );
}
