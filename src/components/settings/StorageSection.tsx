import { useMemo, useState } from 'react';
import { ChevronRight, HardDrive, RefreshCw, Smartphone, Trash2 } from 'lucide-react';
import type { Module } from '../../store/useOgStore';
import { useLibraryStore } from '../../store/useLibraryStore';
import { useStorageVolumesStore } from '../../store/useStorageVolumesStore';
import type { ItemKind, OgItem } from '../../types/OgItem';
import { buildVolumeUsage, formatBytes, isTrashedItem, volumeUsedPercent } from '../../services/storageUsage';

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
  const volumes = useStorageVolumesStore((state) => state.volumes);
  const refreshVolumes = useStorageVolumesStore((state) => state.refresh);
  const [refreshing, setRefreshing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [clearError, setClearError] = useState<string | null>(null);

  const { groups, total, trash, largest, volumeRows } = useMemo(() => {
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
      volumeRows: buildVolumeUsage(live, volumes),
    };
  }, [items, volumes]);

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
      setClearError(cause instanceof Error ? cause.message : 'Could not empty the trash.');
    } finally {
      setClearing(false);
    }
  };

  const refresh = async () => {
    setRefreshing(true);
    try {
      await refreshVolumes();
    } finally {
      setRefreshing(false);
    }
  };

  const liveTotal = total || 1;

  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[var(--surface-2)] text-[var(--accent-ink)]">
            <HardDrive aria-hidden="true" size={17} />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-medium">Storage on this device</p>
            <p className="text-xs text-[var(--muted)]">Phone and SD card · {formatBytes(total)} indexed</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={refreshing}
          aria-label="Refresh storage locations"
          className="grid size-10 shrink-0 place-items-center rounded-lg border border-[var(--border)] text-[var(--muted)] transition-colors hover:bg-[var(--hover)] disabled:opacity-50"
        >
          <RefreshCw aria-hidden="true" size={15} className={refreshing ? 'animate-spin' : undefined} />
        </button>
      </div>

      <div className="mt-4 space-y-2">
        {volumeRows.map(({ volume, count, indexedBytes }) => {
          const percent = volumeUsedPercent(volume);
          const totalBytes = volume.totalBytes ?? 0;
          const capacity = totalBytes > 0;
          const used = volume.usedBytes ?? (capacity ? totalBytes - (volume.freeBytes ?? 0) : 0);
          const unmounted = volume.state !== 'mounted';
          const Icon = volume.kind === 'internal' ? Smartphone : HardDrive;
          return (
            <div key={volume.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[var(--selected)] text-[var(--accent-ink)]">
                  <Icon aria-hidden="true" size={15} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{volume.label}</p>
                  <p className="truncate text-[11px] text-[var(--muted)]">
                    {unmounted ? 'Not inserted · indexed items kept' : `${count} indexed item${count === 1 ? '' : 's'}`}
                  </p>
                </div>
                <p className="shrink-0 font-mono text-xs tabular-nums text-[var(--muted)]">{formatBytes(indexedBytes)}</p>
              </div>
              {capacity && !unmounted ? (
                <>
                  <div
                    className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-[var(--surface-3)]"
                    role="img"
                    aria-label={`${volume.label} ${formatBytes(used)} used of ${formatBytes(volume.totalBytes ?? 0)}`}
                  >
                    <span
                      className="block h-full rounded-full bg-[var(--accent-ink)]"
                      style={{ width: `${percent ?? 0}%` }}
                    />
                  </div>
                  <p className="mt-1.5 text-[11px] text-[var(--muted-2)]">
                    {formatBytes(used)} used · {formatBytes(volume.freeBytes ?? 0)} free of {formatBytes(volume.totalBytes ?? 0)}
                  </p>
                </>
              ) : (
                <p className="mt-1.5 text-[11px] text-[var(--muted-2)]">
                  {unmounted ? 'Files reappear here when the card is detected again.' : 'Capacity unavailable here; size is from OG’s index.'}
                </p>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-5 border-t border-[var(--border)] pt-4">
        <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--muted-2)]">What is taking the space</p>
        {total > 0 ? (
          <>
            <div
              className="mt-2 flex h-2 overflow-hidden rounded-full bg-[var(--surface-3)]"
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
            <ul className="mt-2 divide-y divide-[var(--border)]">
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
              <div className="mt-3">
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
          <p className="mt-2 text-xs leading-relaxed text-[var(--muted)]">
            Nothing stored yet. Scanned media and notes appear here with their size.
          </p>
        )}
      </div>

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
        Device bars show all used space on each volume. Item sizes come from what OG indexed. Emptying trash deletes OG&apos;s copy; files that still exist outside the app are untouched.
      </p>
    </div>
  );
}
