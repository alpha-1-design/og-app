import {
  Archive,
  ChevronRight,
  Clapperboard,
  FileText,
  Image,
  Library,
  Music2,
  Pin,
  Search,
  StickyNote,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useMemo } from 'react';
import type { Module } from '../../store/useOgStore';
import type { ItemKind, OgItem } from '../../types/OgItem';
import { mediaDuration } from '../media/metadata';
import { MediaArtwork } from '../media/MediaArtwork';
import { countByVolume, volumesForItems } from '../../services/storageVolumes';
import { useStorageVolumesStore } from '../../store/useStorageVolumesStore';
import { noteExcerpt } from '../notes/notesUtils';

interface HomeModuleProps {
  items: OgItem[];
  onNavigate: (module: Module) => void;
  onOpenStickyNotes?: () => void;
  onPlay?: (item: OgItem) => void;
  onOpenItem?: (module: Module, itemId: string) => void;
  loading?: boolean;
}

const ITEM_MODULE: Record<ItemKind, Module> = {
  note: 'notes',
  audio: 'music',
  video: 'movies',
  document: 'files',
  image: 'files',
  archive: 'files',
};

const ITEM_LABEL: Record<ItemKind, string> = {
  note: 'Note',
  audio: 'Audio',
  video: 'Video',
  document: 'Document',
  image: 'Image',
  archive: 'Archive',
};

const ITEM_ICON: Record<ItemKind, LucideIcon> = {
  note: StickyNote,
  audio: Music2,
  video: Clapperboard,
  document: FileText,
  image: Image,
  archive: Archive,
};

const LIBRARY_SECTIONS: { kind: ItemKind; label: string; module: Module; icon: LucideIcon }[] = [
  { kind: 'note', label: 'Notes', module: 'notes', icon: StickyNote },
  { kind: 'audio', label: 'Music', module: 'music', icon: Music2 },
  { kind: 'video', label: 'Movies', module: 'movies', icon: Clapperboard },
  { kind: 'image', label: 'Photos', module: 'files', icon: Image },
  { kind: 'document', label: 'Documents', module: 'files', icon: FileText },
];

/** Each library section keeps one accent, used only for its icon. */
const SECTION_TONE: Partial<Record<ItemKind, { icon: string; soft: string }>> = {
  note: { icon: 'var(--accent-notes)', soft: 'var(--accent-notes-soft)' },
  audio: { icon: 'var(--accent-music)', soft: 'var(--accent-music-soft)' },
  video: { icon: 'var(--accent-movies)', soft: 'var(--accent-movies-soft)' },
  image: { icon: 'var(--accent-photos)', soft: 'var(--accent-photos-soft)' },
  document: { icon: 'var(--accent-files)', soft: 'var(--accent-files-soft)' },
};

const formatSize = (bytes: number) => {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: unit ? 1 : 0 }).format(value)} ${units[unit]}`;
};

const formatDate = (timestamp: number) =>
  Number.isFinite(timestamp)
    ? new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(timestamp)
    : 'Date unavailable';

export function HomeModule({ items, onNavigate, onOpenStickyNotes, onPlay, onOpenItem, loading = false }: HomeModuleProps) {
  const visibleItems = items.filter((item) =>
    !item.flags.hidden && !item.flags.vault && !item.collections.includes('OG Trash') && !(item.kind === 'note' && typeof item.metadata.deletedAt === 'number'),
  );
  const stickyNotes = visibleItems
    .filter((item) => item.kind === 'note' && item.metadata.sticky === true)
    .sort((a, b) => b.modifiedAt - a.modifiedAt);
  const pinnedNotes = visibleItems
    .filter((item) => item.kind === 'note' && item.flags.pinned)
    .sort((a, b) => b.modifiedAt - a.modifiedAt)
    .slice(0, 3);
  const recentItems = [...visibleItems].sort((a, b) => b.modifiedAt - a.modifiedAt).slice(0, 4);
  const continueWatching = visibleItems
    .filter((item) => {
      if (item.kind !== 'video' || !item.progress) return false;
      const duration = mediaDuration(item);
      if (!duration) return false;
      const ratio = item.progress.pos / duration;
      return ratio > 0.01 && ratio < 0.9 && item.metadata.watched !== true;
    })
    .sort((a, b) => (b.progress?.updatedAt ?? 0) - (a.progress?.updatedAt ?? 0))
    .slice(0, 8);
  const recentlyPlayed = visibleItems
    .filter((item) => (item.kind === 'audio' || item.kind === 'video') && typeof item.metadata.lastPlayedAt === 'number')
    .sort((a, b) => Number(b.metadata.lastPlayedAt) - Number(a.metadata.lastPlayedAt))
    .slice(0, 6);
  const totalSize = visibleItems.reduce((total, item) => total + Math.max(0, item.size), 0);
  const nativeVolumes = useStorageVolumesStore((state) => state.volumes);
  const locationCounts = useMemo(
    () => countByVolume(visibleItems, volumesForItems(visibleItems, nativeVolumes)),
    [visibleItems, nativeVolumes],
  );
  const sectionCounts = new Map(
    LIBRARY_SECTIONS.map(({ kind }) => [kind, visibleItems.filter((item) => item.kind === kind).length]),
  );
  const isEmpty = visibleItems.length === 0;

  return (
    <div
      className="mx-auto flex h-full w-full max-w-5xl flex-col gap-6 overflow-y-auto px-4 pb-8 pt-5 text-[var(--text)] sm:px-6"
      aria-labelledby="home-title"
    >
      <header className="flex items-center justify-between gap-2.5">
        <h1 id="home-title" className="hidden text-[28px] font-semibold leading-none tracking-[-0.03em] md:block">
          Home
        </h1>
        <button
          type="button"
          aria-label="Open Search"
          onClick={() => onNavigate('search')}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-left text-sm text-[var(--muted)] transition-colors hover:bg-[var(--hover)] md:hidden"
        >
          <Search aria-hidden="true" size={16} className="shrink-0" />
          <span className="truncate">Search your library</span>
        </button>
        <div className="flex shrink-0 items-center gap-2">
          {onOpenStickyNotes && (
            <button
              type="button"
              aria-label="Open sticky notes"
              onClick={onOpenStickyNotes}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm font-medium text-[var(--text-2)] transition-colors hover:bg-[var(--hover)]"
            >
              <StickyNote aria-hidden="true" size={17} /> Sticky
            </button>
          )}
          <button
            type="button"
            aria-label="Open Search"
            onClick={() => onNavigate('search')}
            className="hidden size-11 shrink-0 place-items-center rounded-xl border border-[var(--border)] text-[var(--text-2)] transition-colors hover:bg-[var(--hover)] md:grid"
          >
            <Search aria-hidden="true" size={18} />
          </button>
        </div>
      </header>

      {stickyNotes.length > 0 && (
        <section aria-labelledby="sticky-board-title" className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 id="sticky-board-title" className="og-section-label text-sm">Sticky board</h2>
            {onOpenStickyNotes && (
              <button type="button" onClick={onOpenStickyNotes} className="min-h-11 rounded-xl px-3 text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--hover)]">
                Open
              </button>
            )}
          </div>
          <div className="no-scrollbar -mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-2">
            {stickyNotes.map((note) => {
              const color = typeof note.metadata.stickyColor === 'string' && /^#[0-9a-f]{6}$/i.test(note.metadata.stickyColor)
                ? note.metadata.stickyColor
                : '#f3df7f';
              const body = typeof note.metadata.body === 'string' ? noteExcerpt(note.metadata.body, note.title, 110) : '';
              return (
                <button
                  key={note.id}
                  type="button"
                  onClick={onOpenStickyNotes}
                  className="min-h-24 w-64 shrink-0 snap-start rounded-xl p-3 text-left shadow-[0_10px_24px_-18px_rgba(0,0,0,0.5)] sm:w-72"
                  style={{ backgroundColor: color }}
                >
                  <span className="block truncate text-xs font-bold text-[#20211d]">{note.title}</span>
                  {body && (
                    <span className="mt-1 line-clamp-2 block text-xs leading-relaxed text-[#20211d]/75">
                      {body}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {loading && isEmpty ? (
        <section role="status" aria-label="Opening your library" className="space-y-3">
          <span className="sr-only">Opening your library…</span>
          <div aria-hidden="true" className="h-24 animate-pulse rounded-2xl bg-[var(--surface)]" />
          <div aria-hidden="true" className="h-14 animate-pulse rounded-2xl bg-[var(--surface)]" />
          <div aria-hidden="true" className="h-14 animate-pulse rounded-2xl bg-[var(--surface)]" />
        </section>
      ) : isEmpty ? (
        <section
          aria-labelledby="empty-heading"
          className="relative overflow-hidden rounded-2xl border border-[var(--border)] bg-[linear-gradient(150deg,var(--surface),var(--accent-soft))] px-5 py-6"
        >
          <div aria-hidden="true" className="absolute -right-8 -top-10 size-36 rounded-full border-[22px] border-[var(--accent-soft)] opacity-70" />
          <div className="relative">
            <span className="grid size-11 place-items-center rounded-xl bg-[var(--surface)] text-[var(--accent-ink)]">
              <Library aria-hidden="true" size={20} />
            </span>
            <h2 id="empty-heading" className="mt-4 text-lg font-semibold tracking-[-0.02em]">
              Your library is empty
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('files')}
              className="mt-4 min-h-11 rounded-xl og-glass-btn px-4 text-sm font-semibold text-[var(--bg)]"
            >
              Scan this device
            </button>
          </div>
        </section>
      ) : (
        <section
          aria-labelledby="library-heading"
          className="flex items-center justify-between gap-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-4"
        >
          <h2 id="library-heading" className="og-section-label text-sm">
            Your library
          </h2>
          <div className="shrink-0 text-right">
            <p className="font-mono text-xl font-medium leading-none tabular-nums">{visibleItems.length}</p>
            <p className="mt-1 font-mono text-xs text-[var(--muted)] tabular-nums">{formatSize(totalSize)}</p>
          </div>
        </section>
      )}

      {!isEmpty && locationCounts.length > 0 && (
        <section aria-label="Library by storage location" className="no-scrollbar -mx-1 flex shrink-0 gap-2 overflow-x-auto px-1 pb-1">
          {locationCounts.map((volume) => (
            <button
              key={volume.id}
              type="button"
              onClick={() => onNavigate(volume.kind === 'internal' || volume.kind === 'sd' ? 'files' : 'files')}
              className="min-h-14 shrink-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-left hover:bg-[var(--hover)]"
            >
              <span className="block max-w-36 truncate text-xs font-medium">{volume.label}</span>
              <span className="mt-0.5 block font-mono text-xs tabular-nums text-[var(--muted)]">
                {volume.count} items
              </span>
            </button>
          ))}
        </section>
      )}

      {continueWatching.length > 0 && (
        <section aria-labelledby="continue-heading" className="space-y-3">
          <h2 id="continue-heading" className="og-section-label text-base">
            Continue watching
          </h2>
          <div className="no-scrollbar flex gap-3 overflow-x-auto pb-1">
            {continueWatching.map((item) => {
              const duration = mediaDuration(item);
              const percent = duration ? Math.min(95, Math.round(((item.progress?.pos ?? 0) / duration) * 100)) : 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => (onPlay ? onPlay(item) : onNavigate('movies'))}
                  aria-label={`Continue watching ${item.title || 'untitled video'}`}
                  className="group w-48 shrink-0 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] text-left transition-colors hover:bg-[var(--hover)]"
                >
                  <span className="relative block aspect-[16/10] w-full overflow-hidden bg-[var(--surface-2)]">
                    <MediaArtwork item={item} shape="banner" />
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-1 bg-black/50"
                    >
                      <span className="block h-full bg-[var(--accent-movies)]" style={{ width: `${percent}%` }} />
                    </span>
                  </span>
                  <span className="block p-2.5">
                    <span className="block truncate text-sm font-medium">{item.title}</span>
                    <span className="mt-0.5 block text-xs text-[var(--muted)]">{percent}% watched</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {recentlyPlayed.length > 0 && (
        <section aria-labelledby="played-heading" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 id="played-heading" className="og-section-label text-base">
              Recently played
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('music')}
              className="min-h-11 px-2 text-sm font-medium text-[var(--accent-ink)]"
            >
              Music
            </button>
          </div>
          <div className="no-scrollbar flex gap-3 overflow-x-auto pb-1">
            {recentlyPlayed.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onOpenItem
                  ? onOpenItem(ITEM_MODULE[item.kind], item.id)
                  : onNavigate(ITEM_MODULE[item.kind])}
                aria-label={`Open ${item.title || 'untitled'}`}
                className="w-32 shrink-0 text-left"
              >
                <span className="block aspect-square overflow-hidden rounded-xl border border-[var(--border)]">
                  <MediaArtwork item={item} />
                </span>
                <span className="mt-2 block truncate text-sm font-medium">{item.title || 'Untitled'}</span>
                <span className="mt-0.5 block truncate text-xs text-[var(--muted)]">
                  {item.kind === 'audio' ? 'Track' : 'Video'}
                  {typeof item.metadata.playCount === 'number' ? ` · played ${item.metadata.playCount}×` : ''}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="sections-heading" className="space-y-3">
        <h2 id="sections-heading" className="og-section-label text-base">
          Explore
        </h2>
        <nav aria-label="Library sections">
          <ul className="og-stagger divide-y divide-[var(--border)] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
            {LIBRARY_SECTIONS.map(({ kind, label, module, icon: Icon }) => {
              const count = sectionCounts.get(kind) ?? 0;
              const tone = SECTION_TONE[kind];
              return (
                <li key={kind}>
                  <button
                    type="button"
                    aria-label={`Open ${label}`}
                    onClick={() => onNavigate(module)}
                    className="flex min-h-14 w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--hover)] focus-visible:outline focus-visible:outline-[var(--focus-ring-width)] focus-visible:outline-[var(--focus-ring-color)] focus-visible:outline-offset-[-2px]"
                  >
                    <span
                      aria-hidden="true"
                      className="grid size-9 shrink-0 place-items-center rounded-lg"
                      style={{ backgroundColor: tone?.soft, color: tone?.icon }}
                    >
                      <Icon size={17} strokeWidth={1.8} />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[15px] font-medium">{label}</span>
                    <span className="shrink-0 font-mono text-xs tabular-nums text-[var(--muted)]">{count}</span>
                    <ChevronRight aria-hidden="true" size={16} className="shrink-0 text-[var(--muted-2)]" />
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      </section>

      {pinnedNotes.length > 0 && (
        <section aria-labelledby="pinned-heading" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 id="pinned-heading" className="flex items-center gap-2 text-base font-semibold">
              <Pin aria-hidden="true" size={15} className="text-[var(--accent-ink)]" /> Pinned notes
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('notes')}
              className="min-h-11 px-2 text-sm font-medium text-[var(--accent-ink)]"
            >
              Notes
            </button>
          </div>
          <ul className="divide-y divide-[var(--border)] overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
              {pinnedNotes.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => onOpenItem ? onOpenItem('notes', item.id) : onNavigate('notes')}
                    aria-label={`Open ${item.title || 'untitled note'} in Notes`}
                    className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--hover)] focus-visible:outline focus-visible:outline-[var(--focus-ring-width)] focus-visible:outline-[var(--focus-ring-color)] focus-visible:outline-offset-[-2px]"
                  >
                    <StickyNote aria-hidden="true" size={18} className="shrink-0 text-[var(--muted)]" />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{item.title || 'Untitled note'}</span>
                    <span className="shrink-0 font-mono text-xs text-[var(--muted)]">{formatDate(item.modifiedAt)}</span>
                  </button>
                </li>
              ))}
          </ul>
        </section>
      )}

      {recentItems.length > 0 && (
        <section aria-labelledby="recent-heading" className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 id="recent-heading" className="og-section-label text-base">
              Recent
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('search')}
              className="min-h-11 px-2 text-sm font-medium text-[var(--accent-ink)]"
            >
              Search
            </button>
          </div>
          <ul className="og-stagger divide-y divide-[var(--border)] overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
            {recentItems.map((item) => {
              const Icon = ITEM_ICON[item.kind];
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => onOpenItem ? onOpenItem(ITEM_MODULE[item.kind], item.id) : onNavigate(ITEM_MODULE[item.kind])}
                    aria-label={`Open ${item.title || `untitled ${ITEM_LABEL[item.kind].toLowerCase()}`} in ${ITEM_MODULE[item.kind]}`}
                    className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--hover)] focus-visible:outline focus-visible:outline-[var(--focus-ring-width)] focus-visible:outline-[var(--focus-ring-color)] focus-visible:outline-offset-[-2px]"
                  >
                    <Icon aria-hidden="true" size={18} className="shrink-0 text-[var(--muted)]" />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">
                      {item.title || `Untitled ${ITEM_LABEL[item.kind].toLowerCase()}`}
                    </span>
                    <span className="shrink-0 font-mono text-xs text-[var(--muted)]">{formatDate(item.modifiedAt)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
