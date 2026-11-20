import { useMemo, useState } from 'react';
import { ChevronRight, HardDrive, Trash2 } from 'lucide-react';
import type { Module } from '../../store/useOgStore';
import { useLibraryStore } from '../../store/useLibraryStore';
import type { ItemKind, OgItem } from '../../types/OgItem';
import { formatBytes, isTrashedItem } from '../../services/storageUsage';

interface StorageSectionProps {
  onNavigate?: (module: Module) => void;
}

const GROUPS: { key: string; label: string; kinds: ItemKind[]; module: Module; color: string }[] = [
  { key: 'notes', label: 'Notes', kinds: ['note'], module: 'notes', color: 'var(--accent-notes)' },
  { key: 'music', label: 'Music', kinds: ['audio'], module: 'music', color: 'var(--accent-music)' },
  { key: 'movies', label: 'Movies', kinds: ['video'], module: 'movies', color: 'var(--accent-movies)' },
  { key: 'photos', label: 'Photos', kinds: ['image'], module: 'files', color: 'var(--accent-photos)' },
  { key: 'documents', label: 'Documents', kinds: ['document', 'archive'], module: 'files', color: 'var(--accent-files)' },
];

export function StorageSection({ onNavigate }: StorageSectionProps) {
  const items = useLibraryStore((state) => state.items);
  const removeItem = useLibraryStore((state) => state.removeItem);
  const [confirming, setConfirming] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [clearError, setClearError] = useState<string | null>(null);

  const { groups, total, trash, largest } = useMemo(() => {
    const live = items.filter((item) => !isTrashedItem(item) && !item.flags.vault);
    const trashed = items.filter(isTrashedItem);
    const size = (list: OgItem[]) => list.reduce((sum, item) => sum + Math.max(0, item.size), 0);
    return {
      groups: GROUPS.map((group) => {
        const members = live.filter((item) => group.kinds.includes(item.kind));
        return { ...group, count: members.length, size: size(members) };
      }).filter((group) => group.count > 0),
      total: size(live),
      trash: { count: trashed.length, size: size(trashed), items: trashed },
      largest: [...live].sort((a, b) => b.size - a.size).slice(0, 3),
    };
  }, [items]);

  const emptyTrash = async () => {
    if (!confirming) {
      setConfirming(true);
      return;
    }
    setClearing(true);
    try {
      for (const item of trash.items) await removeItem(item.id);
      setConfirming(false);
      setClearError(null);
    } catch (cause) {
      // A failed removal must not leave the sheet stuck on "clearing".
      setClearError(cause instanceof Error ? cause.message : 'Could not empty the trash.');
    } finally {
      setClearing(false);
    }
  };

  const liveTotal = total || 1;

  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-lg bg-[var(--surface-2)] text-[var(--accent-ink)]">
            <HardDrive aria-hidden="true" size={17} />
          </span>
          <div>
            <p className="text-sm font-medium">Storage on this device</p>
            <p className="text-xs text-[var(--muted)]">Indexed media and notes</p>
          </div>
        </div>
        <p className="font-mono text-lg font-medium leading-none tabular-nums">{formatBytes(total)}</p>
      </div>

      {total > 0 ? (
        <>
          <div
            className="mt-4 flex h-2 overflow-hidden rounded-full bg-[var(--surface-3)]"
            role="img"
            aria-label={groups.map((group) => `${group.label} ${formatBytes(group.size)}`).join(', ')}
          >
            {groups.map((group) => (
              <span
                key={group.key}
                style={{ width: `${(group.size / liveTotal) * 100}%`, backgroundColor: group.color }}
              />
            ))}
          </div>

          <ul className="mt-3 divide-y divide-[var(--border)]">
            {groups.map((group) => (
              <li key={group.key}>
                <button
                  type="button"
                  onClick={() => onNavigate?.(group.module)}
                  className="flex min-h-12 w-full items-center gap-2.5 text-left transition-colors hover:bg-[var(--hover)]"
                >
                  <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: group.color }} />
                  <span className="min-w-0 flex-1 truncate text-sm">{group.label}</span>
                  <span className="shrink-0 text-xs text-[var(--muted)]">{group.count}</span>
                  <span className="w-16 shrink-0 text-right font-mono text-xs tabular-nums text-[var(--muted)]">
                    {formatBytes(group.size)}
                  </span>
                  <ChevronRight aria-hidden="true" size={14} className="shrink-0 text-[var(--muted-2)]" />
                </button>
              </li>
            ))}
          </ul>

          {largest.length > 0 && (
            <div className="mt-4">
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--muted-2)]">Largest items</p>
              <ul className="mt-1.5 space-y-1">
                {largest.map((item) => (
                  <li key={item.id} className="flex items-center gap-2 text-xs">
                    <span className="min-w-0 flex-1 truncate text-[var(--text-2)]">{item.title || 'Untitled'}</span>
                    <span className="shrink-0 font-mono tabular-nums text-[var(--muted)]">{formatBytes(item.size)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      ) : (
        <p className="mt-3 text-xs leading-relaxed text-[var(--muted)]">
          Nothing stored yet. Scanned media and notes appear here with their size.
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3">
        {clearError && <p className="w-full text-xs text-[var(--danger)]">{clearError}</p>}
        <button
          type="button"
          onClick={() => void emptyTrash()}
          disabled={trash.count === 0 || clearing}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border)] px-3.5 text-sm font-medium text-[var(--text-2)] transition-colors hover:bg-[var(--hover)] disabled:opacity-45"
        >
          <Trash2 aria-hidden="true" size={15} />
          {clearing ? 'Clearing…' : confirming ? `Delete ${trash.count} for good` : `Empty trash${trash.count ? ` · ${formatBytes(trash.size)}` : ''}`}
        </button>
        {confirming && (
          <button
            type="button"
            onClick={() => setConfirming(false)}
            className="min-h-11 rounded-xl px-3 text-sm text-[var(--muted)] hover:bg-[var(--hover)]"
          >
            Cancel
          </button>
        )}
      </div>
      <p className="mt-2 text-[11px] leading-relaxed text-[var(--muted-2)]">
        Sizes come from what OG indexed. Emptying trash deletes OG&apos;s copy; files that still exist outside the app are untouched.
      </p>
    </div>
  );
}
