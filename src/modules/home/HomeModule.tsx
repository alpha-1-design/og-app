import { Archive, Clapperboard, FileText, Image, Library, Music2, Pin, Search, StickyNote } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { Module } from '../../store/useOgStore';
import type { ItemKind, OgItem } from '../../types/OgItem';
import { mediaDuration } from '../media/metadata';

interface HomeModuleProps {
  items: OgItem[];
  onNavigate: (module: Module) => void;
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

export function HomeModule({ items, onNavigate, loading = false }: HomeModuleProps) {
  const visibleItems = items.filter((item) => !item.flags.hidden && !item.flags.vault);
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
  const totalSize = visibleItems.reduce((total, item) => total + Math.max(0, item.size), 0);
  const sectionCounts = new Map(LIBRARY_SECTIONS.map(({ kind }) => [
    kind,
    visibleItems.filter((item) => item.kind === kind).length,
  ]));

  return (
    <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col gap-7 overflow-y-auto px-4 py-6 pb-[calc(var(--space-16)+var(--safe-area-bottom))] text-[var(--text)] sm:px-6" aria-labelledby="home-title">
      <header className="flex items-start justify-between gap-4">
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--accent-ink)]">Your space</p>
          <h1 id="home-title" className="text-3xl font-semibold tracking-tight">Home</h1>
          <p className="text-sm text-[var(--muted)]">A living snapshot of everything in your library.</p>
        </div>
        <button
          type="button"
          aria-label="Open Search"
          onClick={() => onNavigate('search')}
          className="mt-1 flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm font-medium hover:bg-[var(--hover)]"
        >
          <Search aria-hidden="true" size={17} /> Search
        </button>
      </header>

      <section
        aria-labelledby="library-heading"
        className="flex items-center justify-between gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4"
      >
        <div className="flex min-w-0 items-center gap-3">
          <Library aria-hidden="true" size={20} className="shrink-0 text-[var(--accent-ink)]" />
          <div className="min-w-0">
            <h2 id="library-heading" className="text-sm font-semibold">Your library</h2>
            <p className="text-xs text-[var(--muted)]">Private and stored on this device</p>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p className="font-mono text-sm font-medium tabular-nums">
            {visibleItems.length} {visibleItems.length === 1 ? 'item' : 'items'}
          </p>
          <p className="font-mono text-xs text-[var(--muted)] tabular-nums">{formatSize(totalSize)}</p>
        </div>
      </section>

      {continueWatching.length > 0 && (
        <section aria-labelledby="continue-heading">
          <h2 id="continue-heading" className="mb-3 text-lg font-semibold">Continue watching</h2>
          <div className="flex gap-3 overflow-x-auto pb-1">
            {continueWatching.map((item) => {
              const duration = mediaDuration(item);
              const percent = duration ? Math.min(95, Math.round(((item.progress?.pos ?? 0) / duration) * 100)) : 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate('movies')}
                  className="w-40 shrink-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-left hover:bg-[var(--hover)]"
                >
                  <span className="block truncate text-sm font-medium">{item.title}</span>
                  <span className="mt-2 block h-1 overflow-hidden rounded-full bg-[var(--surface-3)]">
                    <span className="block h-full bg-[var(--accent)]" style={{ width: `${percent}%` }} />
                  </span>
                  <span className="mt-1 block text-xs text-[var(--muted)]">{percent}% watched</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <section aria-labelledby="sections-heading" className="space-y-3">
        <h2 id="sections-heading" className="text-lg font-semibold">Explore</h2>
        <nav aria-label="Library sections" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {LIBRARY_SECTIONS.map(({ kind, label, module, icon: Icon }) => {
            const count = sectionCounts.get(kind) ?? 0;
            return (
              <button
                key={kind}
                type="button"
                aria-label={`Open ${label}`}
                onClick={() => onNavigate(module)}
                className="group flex min-h-28 flex-col justify-between rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-left transition-colors hover:border-[var(--border-2)] hover:bg-[var(--hover)] focus-visible:outline focus-visible:outline-[var(--focus-ring-width)] focus-visible:outline-[var(--focus-ring-color)]"
              >
                <Icon aria-hidden="true" size={20} className="text-[var(--accent-ink)] transition-transform group-hover:scale-105" />
                <span className="flex w-full items-end justify-between gap-2">
                  <span className="text-sm font-medium">{label}</span>
                  <span className="font-mono text-xs tabular-nums text-[var(--muted)]">{count}</span>
                </span>
              </button>
            );
          })}
        </nav>
      </section>

      {loading && visibleItems.length === 0 ? (
        <section role="status" className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
          <p className="text-sm text-[var(--muted)]">Opening your library…</p>
        </section>
      ) : visibleItems.length === 0 ? (
        <section className="relative overflow-hidden rounded-2xl border border-[var(--border)] bg-[linear-gradient(135deg,var(--surface),var(--accent-soft))] p-5 sm:p-7" aria-labelledby="empty-heading">
          <div aria-hidden="true" className="absolute -right-7 -top-10 size-40 rounded-full border-[24px] border-[var(--accent-soft)] opacity-70" />
          <div className="relative max-w-md">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--accent-ink)]">First step</p>
            <h2 id="empty-heading" className="mt-2 text-xl font-semibold tracking-tight">Start with a scan</h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">Find media and files you can access on this device. Your library stays here.</p>
            <button type="button" onClick={() => onNavigate('files')} className="mt-4 min-h-11 rounded-xl bg-[var(--accent-ink)] px-4 text-sm font-semibold text-[var(--bg)]">
              Scan this device
            </button>
          </div>
        </section>
      ) : null}

      {visibleItems.length > 0 && <section aria-labelledby="pinned-heading" className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 id="pinned-heading" className="flex items-center gap-2 text-base font-semibold">
            <Pin aria-hidden="true" size={16} className="text-[var(--accent-ink)]" /> Pinned notes
          </h2>
          <button type="button" onClick={() => onNavigate('notes')} className="min-h-11 px-2 text-sm font-medium text-[var(--accent-ink)]">
            Notes
          </button>
        </div>
        {pinnedNotes.length ? (
          <ul className="divide-y divide-[var(--border)] overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
            {pinnedNotes.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => onNavigate('notes')}
                  aria-label={`Open ${item.title || 'untitled note'} in Notes`}
                  className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left hover:bg-[var(--hover)] focus-visible:outline focus-visible:outline-[var(--focus-ring-width)] focus-visible:outline-[var(--focus-ring-color)] focus-visible:outline-offset-[-2px]"
                >
                  <StickyNote aria-hidden="true" size={18} className="shrink-0 text-[var(--muted)]" />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{item.title || 'Untitled note'}</span>
                  <span className="shrink-0 font-mono text-xs text-[var(--muted)]">{formatDate(item.modifiedAt)}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--muted)]">
            No pinned notes yet. Pin a note to keep it close.
          </p>
        )}
      </section>}

      {recentItems.length > 0 && <section aria-labelledby="recent-heading" className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 id="recent-heading" className="text-base font-semibold">Recent</h2>
          <button type="button" onClick={() => onNavigate('search')} className="min-h-11 px-2 text-sm font-medium text-[var(--accent-ink)]">
            Search
          </button>
        </div>
        {recentItems.length ? (
          <ul className="divide-y divide-[var(--border)] overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
            {recentItems.map((item) => {
              const Icon = ITEM_ICON[item.kind];
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => onNavigate(ITEM_MODULE[item.kind])}
                    aria-label={`Open ${item.title || `untitled ${ITEM_LABEL[item.kind].toLowerCase()}`} in ${ITEM_MODULE[item.kind]}`}
                    className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left hover:bg-[var(--hover)] focus-visible:outline focus-visible:outline-[var(--focus-ring-width)] focus-visible:outline-[var(--focus-ring-color)] focus-visible:outline-offset-[-2px]"
                  >
                    <Icon aria-hidden="true" size={18} className="shrink-0 text-[var(--muted)]" />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{item.title || `Untitled ${ITEM_LABEL[item.kind].toLowerCase()}`}</span>
                    <span className="shrink-0 font-mono text-xs text-[var(--muted)]">{formatDate(item.modifiedAt)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}
      </section>}
    </div>
  );
}
