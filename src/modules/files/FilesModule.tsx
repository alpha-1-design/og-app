import { clsx } from 'clsx';
import { EmptyState } from '../../components/ui/EmptyState';
import {
  Archive,
  AudioLines,
  BookOpen,
  FileText,
  FolderPlus,
  Grid2X2,
  HardDrive,
  Image,
  List,
  LoaderCircle,
  RefreshCw,
  Search,
  ScanSearch,
  ShieldAlert,
  ShieldCheck,
  X,
  Clapperboard,
  CopyCheck,
  FileUp,
  ArrowUpDown,
  Trash2,
  RotateCcw,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { deviceScanner } from '../../platform/capacitor/deviceScanner';
import { getPlatform } from '../../platform/runtime';
import { groupDuplicates } from '../../services/discovery/duplicates';
import { onScanProgress } from '../../services/deviceLibrary';
import { useLibraryStore } from '../../store/useLibraryStore';
import { useShareStore } from '../../store/useShareStore';
import { DocumentReader } from '../documents/DocumentReader';
import { MediaArtwork } from '../media/MediaArtwork';
import { marksFrom, withReadingState, type ReadingMark } from '../documents/readingMarks';
import { citationsFrom, withCitation, type CitationEntry } from '../../services/citations';
import { inspectBytes, type IntegrityReport } from '../../services/integrity';
import {
  moveToQuarantine,
  QUARANTINE_COLLECTION,
  quarantineReasons,
  restoreFromQuarantine,
} from '../../services/quarantine';
import { appendAudit } from '../../services/auditLog';
import { useBackClose } from '../../services/backNavigation';
import { diffLines, type DiffLine } from '../../services/documentCompare';
import type { OgItem } from '../../types/OgItem';
import { isOgTrashed, moveToOgTrash, restoreFromOgTrash } from '../../services/trash';

type FileFilter = 'all' | 'image' | 'video' | 'audio' | 'document' | 'hidden' | 'duplicates' | 'trash';
type FileSort = 'recent' | 'name' | 'size';
type ViewMode = 'grid' | 'list';
type FileItem = OgItem & { kind: Exclude<OgItem['kind'], 'note'> };

interface FilesModuleProps {
  items: OgItem[];
  loading?: boolean;
  initialItemId?: string | null;
  onItemOpened?: () => void;
  onScanDevice?: () => Promise<number>;
  onAddDocumentFolder?: () => Promise<number>;
  discoveredDownloads?: OgItem[];
  onDismissDownloads?: () => void;
}

const FILTERS: Array<{ id: FileFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'image', label: 'Photos' },
  { id: 'video', label: 'Videos' },
  { id: 'audio', label: 'Audio' },
  { id: 'document', label: 'Documents' },
  { id: 'hidden', label: 'Hidden' },
  { id: 'duplicates', label: 'Duplicates' },
  { id: 'trash', label: 'OG Trash' },
];

const KIND_LABEL: Record<Exclude<OgItem['kind'], 'note'>, string> = {
  image: 'Photo',
  video: 'Video',
  audio: 'Audio',
  document: 'Document',
  archive: 'Archive',
};

const KIND_ICON: Record<Exclude<OgItem['kind'], 'note'>, LucideIcon> = {
  image: Image,
  video: Clapperboard,
  audio: AudioLines,
  document: FileText,
  archive: Archive,
};

function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return 'Size unavailable';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = -1;
  do {
    value /= 1024;
    unit += 1;
  } while (value >= 1024 && unit < units.length - 1);
  return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value)} ${units[unit]}`;
}

function formatDate(timestamp: number): string {
  return Number.isFinite(timestamp)
    ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(timestamp)
    : 'Date unavailable';
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Files could not be scanned. Please try again.';
}

export function FilesModule({
  items,
  loading = false,
  initialItemId,
  onItemOpened,
  onScanDevice,
  onAddDocumentFolder,
  discoveredDownloads = [],
  onDismissDownloads,
}: FilesModuleProps) {
  const [filter, setFilter] = useState<FileFilter>('all');
  const [query, setQuery] = useState('');
  const [view, setView] = useState<ViewMode>('grid');
  const [sort, setSort] = useState<FileSort>('recent');
  const [folderFilter, setFolderFilter] = useState('all');
  const [volumeFilter, setVolumeFilter] = useState('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState<number | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanCount, setScanCount] = useState<number | null>(null);
  const [includeHiddenDuplicates, setIncludeHiddenDuplicates] = useState(false);
  const [selectedRemovalIds, setSelectedRemovalIds] = useState<Set<string>>(() => new Set());
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const [confirmSinglePhotoDelete, setConfirmSinglePhotoDelete] = useState(false);
  const [removalMessage, setRemovalMessage] = useState<string | null>(null);
  const [readerDocument, setReaderDocument] = useState<{ item: OgItem; bytes: ArrayBuffer | null } | null>(null);
  const [readerError, setReaderError] = useState<string | null>(null);
  const readingSaveQueue = useRef(Promise.resolve());

  const openInReader = async (item: OgItem) => {
    if (!item.sourcePath) return;
    if (item.mime !== 'application/pdf') {
      try {
        if (getPlatform().kind === 'capacitor') {
          await deviceScanner.openFile(item.sourcePath, item.mime || 'application/octet-stream');
        } else {
          window.open(item.sourcePath, '_blank', 'noopener,noreferrer');
        }
        setReaderError(null);
      } catch (cause) {
        setReaderError(cause instanceof Error ? cause.message : 'No installed app could open this file.');
      }
      return;
    }
    try {
      const bytes = await getPlatform().filesystem.readUriBytes(item.sourcePath);
      const copy = new Uint8Array(bytes);
      setReaderDocument({ item, bytes: copy.buffer as ArrayBuffer });
      setReaderError(null);
    } catch (cause) {
      setReaderError(cause instanceof Error ? cause.message : 'The file could not be read on this device.');
    }
  };

  const persistReading = (item: OgItem, page: number, marks: ReadingMark[], citations: CitationEntry[]) => {
    const save = readingSaveQueue.current.catch(() => undefined).then(async () => {
      const latest = useLibraryStore.getState().items.find((entry) => entry.id === item.id) ?? item;
      const mergedCitations = citationsFrom(latest);
      for (const citation of citations) {
        if (!mergedCitations.some((entry) => entry.createdAt === citation.createdAt && entry.style === citation.style && entry.text === citation.text)) {
          mergedCitations.push(citation);
        }
      }
      const stored = mergedCitations.reduce(withCitation, withReadingState(latest, page, marks));
      await useLibraryStore.getState().upsertItem(stored);
    });
    readingSaveQueue.current = save.catch(() => undefined);
    return save;
  };

  const [integrity, setIntegrity] = useState<{ itemId: string; report: IntegrityReport } | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [compare, setCompare] = useState<{ against: string; lines: DiffLine[] } | null>(null);
  useBackClose(() => setSelectedId(null), selectedId !== null);
  useBackClose(() => setCompare(null), compare !== null);
  useBackClose(() => setConfirmRemoval(false), confirmRemoval);
  useBackClose(() => setConfirmSinglePhotoDelete(false), confirmSinglePhotoDelete);

  const audit = (action: string, itemId: string, detail: string) =>
    void appendAudit(getPlatform().database, { action, itemId, detail }).catch(() => undefined);

  const runInspection = async (target: OgItem) => {
    if (!target.sourcePath) return;
    setInspecting(true);
    try {
      const bytes = await getPlatform().filesystem.readUriBytes(target.sourcePath);
      setIntegrity({ itemId: target.id, report: inspectBytes(bytes, target) });
      setReaderError(null);
      audit('inspect', target.id, inspectBytes(bytes, target).status);
    } catch (cause) {
      setReaderError(cause instanceof Error ? cause.message : 'The file could not be read on this device.');
    } finally {
      setInspecting(false);
    }
  };

  const compareWith = async (target: OgItem, other: OgItem) => {
    if (!target.sourcePath || !other.sourcePath) return;
    try {
      const [left, right] = await Promise.all([
        getPlatform().filesystem.readUriBytes(target.sourcePath),
        getPlatform().filesystem.readUriBytes(other.sourcePath),
      ]);
      const decode = (bytes: Uint8Array) => new TextDecoder('utf-8', { fatal: false }).decode(bytes);
      setCompare({ against: other.id, lines: diffLines(decode(left), decode(right)) });
      audit('compare', target.id, other.title);
    } catch (cause) {
      setReaderError(cause instanceof Error ? cause.message : 'The files could not be compared.');
    }
  };

  const allFiles = useMemo(
    () => items.filter((item): item is FileItem =>
      item.kind !== 'note' && !item.flags.vault),
    [items],
  );
  const deviceFolders = useMemo(() => [...new Set(allFiles
    .filter((item) => !isOgTrashed(item))
    .map((item) => String(item.metadata.relativePath ?? '').trim())
    .filter(Boolean))].sort((a, b) => a.localeCompare(b)), [allFiles]);
  const storageVolumes = useMemo(() => [...new Set(allFiles
    .filter((item) => !isOgTrashed(item))
    .map((item) => String(item.metadata.volume ?? '').trim())
    .filter(Boolean))].sort((a, b) => a.localeCompare(b)), [allFiles]);
  const files = useMemo(() => allFiles.filter((item) => !item.flags.hidden && !isOgTrashed(item)), [allFiles]);
  const duplicateGroups = useMemo(
    () => groupDuplicates(allFiles.filter((item) => !isOgTrashed(item)), includeHiddenDuplicates),
    [allFiles, includeHiddenDuplicates],
  );
  const visibleDuplicateGroups = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return duplicateGroups.filter((group) =>
      !normalizedQuery || group.items.some((item) => item.title.toLocaleLowerCase().includes(normalizedQuery)));
  }, [duplicateGroups, query]);
  const visibleFiles = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    const source: FileItem[] = filter === 'trash'
      ? allFiles.filter(isOgTrashed)
      : filter === 'hidden'
        ? allFiles.filter((item) => item.flags.hidden && !isOgTrashed(item))
        : filter === 'duplicates'
          ? visibleDuplicateGroups.flatMap((group) => group.items)
          : files;
    return source
      .filter((item) => ['all', 'hidden', 'duplicates', 'trash'].includes(filter) || item.kind === filter)
      .filter((item) => folderFilter === 'all' || String(item.metadata.relativePath ?? '') === folderFilter)
      .filter((item) => volumeFilter === 'all' || String(item.metadata.volume ?? '') === volumeFilter)
      .filter((item) => !normalizedQuery || item.title.toLocaleLowerCase().includes(normalizedQuery))
      .sort((left, right) => sort === 'name'
        ? left.title.localeCompare(right.title)
        : sort === 'size'
          ? right.size - left.size
          : right.modifiedAt - left.modifiedAt);
  }, [allFiles, files, filter, folderFilter, query, sort, visibleDuplicateGroups, volumeFilter]);
  const selectedItem = allFiles.find((item) => item.id === selectedId);
  const selectedVisiblePhotoId = filter === 'image' && view === 'grid' && selectedId && visibleFiles.some((item) => item.id === selectedId) ? selectedId : null;
  const updateSelected = (item: OgItem) => void useLibraryStore.getState().upsertItem(item).catch((error: unknown) => {
    setScanError(error instanceof Error ? error.message : 'The file could not be updated.');
  });
  const scanWarnings = [...new Set(items.flatMap((item) => {
    const warnings = item.metadata.scanWarnings;
    return Array.isArray(warnings) ? warnings.filter((warning): warning is string => typeof warning === 'string') : [];
  }))];
  const selectedRemovalItems = visibleDuplicateGroups.flatMap((group) => group.items.filter((item) => selectedRemovalIds.has(item.id)));
  const canRemoveSelected = getPlatform().kind === 'capacitor'
    && selectedRemovalItems.length > 0
    && selectedRemovalItems.every((item) => item.sourcePath?.startsWith('content://media/'));

  const scanDevice = useCallback(async () => {
    if (!onScanDevice) return;
    setScanning(true);
    setScanError(null);
    setScanProgress(null);
    const stopProgress = onScanProgress(({ count }) => setScanProgress(count));
    try {
      setScanCount(await onScanDevice());
    } catch (error) {
      setScanError(getErrorMessage(error));
    } finally {
      stopProgress();
      setScanning(false);
      setScanProgress(null);
    }
  }, [onScanDevice]);
  const addDocumentFolder = useCallback(async () => {
    if (!onAddDocumentFolder) return;
    setScanning(true);
    setScanError(null);
    try {
      setScanCount(await onAddDocumentFolder());
    } catch (error) {
      setScanError(getErrorMessage(error));
    } finally {
      setScanning(false);
    }
  }, [onAddDocumentFolder]);

  const toggleRemovalSelection = (groupItems: OgItem[], itemId: string) => {
    setRemovalMessage(null);
    setSelectedRemovalIds((current) => {
      const next = new Set(current);
      if (next.has(itemId)) {
        next.delete(itemId);
      } else {
        const selectedInGroup = groupItems.filter(({ id }) => next.has(id)).length;
        if (selectedInGroup >= groupItems.length - 1) {
          setRemovalMessage('Keep at least one photo in each duplicate group.');
          return current;
        }
        next.add(itemId);
      }
      return next;
    });
  };

  const removeSinglePhoto = async () => {
    if (!selectedItem?.sourcePath?.startsWith('content://media/')) return;
    setScanning(true);
    try {
      const result = await deviceScanner.requestMediaDelete({ uris: [selectedItem.sourcePath] });
      if (result.deleted) {
        await useLibraryStore.getState().removeItem(selectedItem.id);
        setSelectedId(null);
        setRemovalMessage('Photo removed after Android confirmation.');
      } else {
        setRemovalMessage('Android canceled the request. No photos were removed.');
      }
    } catch (error) {
      setScanError(getErrorMessage(error));
    } finally {
      setScanning(false);
      setConfirmSinglePhotoDelete(false);
    }
  };

  const removeSelectedDuplicates = async () => {
    if (!canRemoveSelected) return;
    setScanning(true);
    setScanError(null);
    setRemovalMessage(null);
    try {
      const result = await deviceScanner.requestMediaDelete({
        uris: selectedRemovalItems.map((item) => item.sourcePath!),
      });
      if (!result.deleted) {
        setRemovalMessage('Android canceled the request. No photos were removed.');
      } else {
        await Promise.all(result.ids.map((id) => useLibraryStore.getState().removeItem(id)));
        setRemovalMessage(`Removed ${result.ids.length} selected photo${result.ids.length === 1 ? '' : 's'} after Android confirmation.`);
        setSelectedRemovalIds(new Set());
      }
    } catch (error) {
      setScanError(getErrorMessage(error));
    } finally {
      setScanning(false);
      setConfirmRemoval(false);
    }
  };

  useEffect(() => {
    void scanDevice();
  }, [scanDevice]);

  useEffect(() => {
    if (!initialItemId || loading || scanning) return;
    if (!allFiles.some((item) => item.id === initialItemId)) return;
    setFilter('all');
    setQuery('');
    setSelectedId(initialItemId);
    onItemOpened?.();
  }, [allFiles, initialItemId, loading, onItemOpened, scanning]);

  useEffect(() => {
    const duplicateIds = new Set(visibleDuplicateGroups.flatMap((group) => group.items.map(({ id }) => id)));
    setSelectedRemovalIds((current) => new Set([...current].filter((id) => duplicateIds.has(id))));
  }, [visibleDuplicateGroups]);

  const detailPanel = selectedItem && (
    <aside
      aria-label="File details"
      className="flex h-full min-h-0 flex-col overflow-y-auto border-[var(--border)] bg-[var(--surface)] p-5 lg:w-80 lg:flex-none lg:border-l"
    >
      <div className="mb-6 flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">Details</h2>
        <button
          type="button"
          aria-label="Close details"
          onClick={() => setSelectedId(null)}
          className="flex h-11 w-11 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--hover)] focus-visible:outline focus-visible:outline-[var(--focus-ring-width)] focus-visible:outline-[var(--focus-ring-color)]"
        >
          <X aria-hidden size={18} />
        </button>
      </div>
      <div className="mb-5 flex aspect-[4/3] items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)]">
        {(() => {
          const Icon = KIND_ICON[selectedItem.kind];
          return <Icon aria-hidden size={42} strokeWidth={1.4} className="text-[var(--accent-files)]" />;
        })()}
      </div>
      <h3 className="break-words text-base font-semibold">{selectedItem.title || 'Untitled file'}</h3>
      <p className="mt-1 text-sm text-[var(--muted)]">{KIND_LABEL[selectedItem.kind]}</p>
      {selectedItem.metadata.kindInferredFromExtension === true && (
        <p className="mt-2 text-xs text-[var(--muted)]">
          Classified from the filename because the provider did not identify its type. Playback support depends on this device and its codecs.
        </p>
      )}
      {selectedItem.kind === 'document' && selectedItem.mime === 'application/pdf' && selectedItem.sourcePath && (
        <button
          type="button"
          onClick={() => void openInReader(selectedItem)}
          className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-[var(--accent-files)] bg-[var(--accent-files-soft)] px-3 text-sm font-medium"
        >
          <BookOpen aria-hidden size={16} /> Open reader
        </button>
      )}
      {selectedItem.kind === 'image' && selectedItem.sourcePath && (
        <button
          type="button"
          onClick={() => void openInReader(selectedItem)}
          className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-[var(--accent-files)] bg-[var(--accent-files-soft)] px-3 text-sm font-medium"
        >
          <Image aria-hidden size={16} /> Open photo
        </button>
      )}
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => useShareStore.getState().open(selectedItem)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm">
          <FileUp aria-hidden size={15} /> Share
        </button>
        {selectedItem.kind === 'image' && getPlatform().kind === 'capacitor' && selectedItem.sourcePath?.startsWith('content://media/') && (
          <button type="button" onClick={() => setConfirmSinglePhotoDelete(true)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[var(--danger)] px-3 text-sm text-[var(--danger)]">
            <Trash2 aria-hidden size={15} /> Delete photo
          </button>
        )}
        {isOgTrashed(selectedItem) ? (
          <button type="button" onClick={() => updateSelected(restoreFromOgTrash(selectedItem))} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm">
            <RotateCcw aria-hidden size={15} /> Restore from OG Trash
          </button>
        ) : (
          <button type="button" onClick={() => updateSelected(moveToOgTrash(selectedItem))} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm">
            <Trash2 aria-hidden size={15} /> Move to OG Trash
          </button>
        )}
      </div>
      {selectedItem.sourcePath && (() => {
        const activeReport = integrity && integrity.itemId === selectedItem.id ? integrity.report : undefined;
        const reasons = quarantineReasons(selectedItem, activeReport);
        const quarantined = selectedItem.collections.includes(QUARANTINE_COLLECTION);
        return (
          <div className="mt-4 rounded-xl border border-[var(--border)] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold">Integrity & hidden content</span>
              <button
                type="button"
                onClick={() => void runInspection(selectedItem)}
                disabled={inspecting}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[var(--border)] px-2.5 text-xs hover:bg-[var(--hover)] disabled:opacity-60"
              >
                {inspecting ? <LoaderCircle aria-hidden size={13} className="animate-spin" /> : <ShieldCheck aria-hidden size={13} />}
                {inspecting ? 'Scanning…' : 'Inspect'}
              </button>
            </div>

            {quarantined && (
              <div className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-[var(--danger-soft)] px-2 py-1.5 text-xs text-[var(--danger)]">
                <span>In quarantine</span>
                <button
                  type="button"
                  onClick={() => {
                    useLibraryStore.getState().upsertItem(restoreFromQuarantine(selectedItem));
                    audit('restore', selectedItem.id, '');
                  }}
                  className="underline"
                >
                  Restore
                </button>
              </div>
            )}

            {reasons.length > 0 && (
              <ul className="mt-2 space-y-1">
                {reasons.map((reason) => (
                  <li key={reason} className="flex items-center gap-1.5 text-xs text-[var(--danger)]">
                    <ShieldAlert aria-hidden size={12} /> {reason}
                  </li>
                ))}
              </ul>
            )}

            {!quarantined && reasons.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  useLibraryStore.getState().upsertItem(moveToQuarantine(selectedItem));
                  audit('quarantine', selectedItem.id, reasons.join(', '));
                }}
                className="mt-2 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-[var(--danger)] px-3 text-xs text-[var(--danger)]"
              >
                <ShieldAlert aria-hidden size={13} /> Move to quarantine
              </button>
            )}

            {activeReport && (
              <div className="mt-3 space-y-2 text-xs">
                <p>
                  Status:{' '}
                  <span className={activeReport.status === 'ok' ? 'text-[var(--muted)]' : 'text-[var(--danger)]'}>
                    {activeReport.status}
                  </span>{' '}
                  · Entropy {(activeReport.entropy * 100).toFixed(0)}% · Trailing {activeReport.trailingBytes}B
                </p>
                <ul className="space-y-1">
                  {activeReport.checks.map((check) => (
                    <li key={check.label} className={check.passed ? 'text-[var(--muted)]' : 'text-[var(--danger)]'}>
                      {check.passed ? '✓' : '✗'} {check.label}: {check.detail}
                    </li>
                  ))}
                </ul>
                {activeReport.strings.length > 0 && (
                  <div>
                    <p className="font-medium">Printable strings</p>
                    <p className="mt-1 line-clamp-4 break-all text-[var(--muted)]">{activeReport.strings.join(' | ')}</p>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })()}
      {selectedItem.sourcePath && items.some((other) => other.id !== selectedItem.id && other.title === selectedItem.title) && (
        <div className="mt-4 rounded-xl border border-[var(--border)] p-3">
          <span className="text-xs font-semibold">Versions</span>
          <ul className="mt-2 space-y-1">
            {items
              .filter((other) => other.id !== selectedItem.id && other.title === selectedItem.title)
              .map((other) => (
                <li key={other.id}>
                  <button
                    type="button"
                    onClick={() => void compareWith(selectedItem, other)}
                    className="w-full truncate text-left text-xs text-[var(--accent-ink)] hover:underline"
                  >
                    Compare with “{other.title}”
                  </button>
                </li>
              ))}
          </ul>
        </div>
      )}
      <dl className="mt-6 space-y-4 text-sm">
        {selectedItem.flags.hidden && (
          <div>
            <dt className="text-xs text-[var(--muted)]">Hidden reason</dt>
            <dd className="mt-1">{String(selectedItem.metadata.hiddenReason ?? 'Hidden file')}</dd>
          </div>
        )}
        <div>
          <dt className="text-xs text-[var(--muted)]">File type</dt>
          <dd className="mt-1 break-all">{selectedItem.mime || 'Unknown'}</dd>
        </div>
        <div>
          <dt className="text-xs text-[var(--muted)]">Size</dt>
          <dd className="mt-1">{formatSize(selectedItem.size)}</dd>
        </div>
        <div>
          <dt className="text-xs text-[var(--muted)]">Modified</dt>
          <dd className="mt-1">{formatDate(selectedItem.modifiedAt)}</dd>
        </div>
        {selectedItem.sourcePath && (
          <div>
            <dt className="text-xs text-[var(--muted)]">Location</dt>
            <dd className="mt-1 break-all">{selectedItem.sourcePath}</dd>
          </div>
        )}
        {selectedItem.tags.length > 0 && (
          <div>
            <dt className="text-xs text-[var(--muted)]">Tags</dt>
            <dd className="mt-2 flex flex-wrap gap-2">
              {selectedItem.tags.map((tag) => (
                <span key={tag} className="rounded-full bg-[var(--surface-2)] px-2.5 py-1 text-xs">{tag}</span>
              ))}
            </dd>
          </div>
        )}
      </dl>
    </aside>
  );

  return (
    <section
      aria-labelledby="files-title"
      aria-busy={loading || scanning}
      className="flex h-full min-h-0 flex-col bg-[var(--bg)] text-[var(--text)]"
    >
      {discoveredDownloads.length > 0 && filter !== 'trash' && (
        <aside className="flex-none border-b border-[var(--border)] bg-[var(--accent-files-soft)] px-4 py-3 sm:px-6" aria-label="New Downloads">
          <div className="mx-auto flex max-w-6xl items-start gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold">New in Downloads</h2>
              <ul className="mt-1 space-y-1">
                {discoveredDownloads.slice(0, 5).map((download) => (
                  <li key={download.id} className="flex items-center justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate">{download.title}</span>
                    <button type="button" onClick={() => { setFilter('all'); setFolderFilter(String(download.metadata.relativePath ?? 'all')); setSelectedId(download.id); onDismissDownloads?.(); }} className="shrink-0 text-xs font-medium underline">Review</button>
                  </li>
                ))}
              </ul>
              {discoveredDownloads.length > 5 && <p className="mt-1 text-xs text-[var(--muted)]">+{discoveredDownloads.length - 5} more new downloads</p>}
            </div>
            <button type="button" aria-label="Dismiss new Downloads" onClick={onDismissDownloads} className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-[var(--hover)]"><X size={17} /></button>
          </div>
        </aside>
      )}
      {readerError && (
        <p className="flex-none border-b border-[var(--danger)] bg-[var(--danger-soft)] px-4 py-2 text-xs text-[var(--danger)]">
          {readerError}{' '}
          <button type="button" onClick={() => setReaderError(null)} className="underline">
            Dismiss
          </button>
        </p>
      )}
      <header className="flex-none border-b border-[var(--border)] px-4 py-5 sm:px-6 sm:py-6">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 id="files-title" className="sr-only">Files</h1>
              <p className="text-xs text-[var(--muted)] sm:hidden">
                Private on this device.
              </p>
              <p className="hidden text-sm text-[var(--muted)] sm:block">
                Everything OG finds stays private on this device.
              </p>
            </div>
            <div role="group" aria-label="Layout" className="flex shrink-0 rounded-lg border border-[var(--border)] p-0.5">
              <button
                type="button"
                aria-label="Grid view"
                aria-pressed={view === 'grid'}
                onClick={() => setView('grid')}
                className={clsx('flex h-11 w-11 items-center justify-center rounded-md focus-visible:outline focus-visible:outline-[var(--focus-ring-width)] focus-visible:outline-[var(--focus-ring-color)]', view === 'grid' ? 'bg-[var(--selected)] text-[var(--text)]' : 'text-[var(--muted)] hover:bg-[var(--hover)]')}
              >
                <Grid2X2 aria-hidden size={17} />
              </button>
              <button
                type="button"
                aria-label="List view"
                aria-pressed={view === 'list'}
                onClick={() => setView('list')}
                className={clsx('flex h-11 w-11 items-center justify-center rounded-md focus-visible:outline focus-visible:outline-[var(--focus-ring-width)] focus-visible:outline-[var(--focus-ring-color)]', view === 'list' ? 'bg-[var(--selected)] text-[var(--text)]' : 'text-[var(--muted)] hover:bg-[var(--hover)]')}
              >
                <List aria-hidden size={17} />
              </button>
            </div>
          </div>

          {(onAddDocumentFolder || onScanDevice) && (
            <div className="flex flex-wrap gap-2">
              {onAddDocumentFolder && (
                <button type="button" onClick={() => void addDocumentFolder()} disabled={scanning} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 text-sm font-medium hover:bg-[var(--hover)] disabled:opacity-60">
                  <FolderPlus aria-hidden size={17} /> Add folder
                </button>
              )}
              {onScanDevice && (
                <button type="button" onClick={() => void scanDevice()} disabled={scanning} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 text-sm font-medium hover:bg-[var(--hover)] disabled:opacity-60">
                  {scanning ? <LoaderCircle aria-hidden size={17} className="animate-spin" /> : <RefreshCw aria-hidden size={17} />}
                  {scanning ? 'Scanning…' : 'Refresh library'}
                </button>
              )}
            </div>
          )}

          {!scanning && (scanError || (scanCount !== null && scanCount > 0) || removalMessage) && (
            <div aria-live="polite" className="text-sm">
              {scanError && <p role="alert" className="text-[var(--danger)]">{scanError}</p>}
              {!scanError && scanCount !== null && scanCount > 0 && <p className="text-[var(--muted)]">Found {scanCount} device files.</p>}
              {!scanError && removalMessage && <p role="status" className="text-[var(--muted)]">{removalMessage}</p>}
            </div>
          )}

          <div className="flex flex-col gap-3">
            <div className="flex min-w-0 items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3">
              <Search aria-hidden size={17} className="shrink-0 text-[var(--muted)]" />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label="Filter files by title"
                placeholder="Filter by title"
                className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[var(--muted-2)]"
              />
              {query && <button type="button" aria-label="Clear title filter" onClick={() => setQuery('')} className="flex h-11 w-11 items-center justify-center rounded-md text-[var(--muted)] hover:bg-[var(--hover)]"><X aria-hidden size={15} /></button>}
            </div>
            <div role="group" aria-label="Filter files" className="-mx-1 flex flex-wrap gap-2 px-1 pb-1">
              {FILTERS.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={filter === id}
                  onClick={() => setFilter(id)}
                  className={clsx('min-h-11 shrink-0 rounded-full border px-3 text-sm transition-colors focus-visible:outline focus-visible:outline-[var(--focus-ring-width)] focus-visible:outline-[var(--focus-ring-color)]', filter === id ? 'border-[var(--accent-files)] bg-[var(--accent-files-soft)] text-[var(--text)]' : 'border-[var(--border)] text-[var(--muted)] hover:bg-[var(--hover)]')}
                >
                  {label}
                </button>
              ))}
            </div>
            {storageVolumes.length > 0 && (
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <span className="shrink-0 text-[var(--muted)]">Media storage</span>
                <select aria-label="Filter by storage location" value={volumeFilter} onChange={(event) => setVolumeFilter(event.target.value)} className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
                  <option value="all">All storage locations</option>
                  {storageVolumes.map((volume) => <option key={volume} value={volume}>{volume === 'external_primary' ? 'Internal/shared storage' : `Additional media volume (${volume})`}</option>)}
                </select>
              </label>
            )}
            {deviceFolders.length > 0 && (
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <span className="shrink-0 text-[var(--muted)]">Folder</span>
                <select aria-label="Filter by device folder" value={folderFilter} onChange={(event) => setFolderFilter(event.target.value)} className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
                  <option value="all">All folders</option>
                  {deviceFolders.map((folder) => <option key={folder} value={folder}>{folder}</option>)}
                </select>
              </label>
            )}
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <ArrowUpDown aria-hidden size={16} className="text-[var(--muted)]" />
              <span className="text-[var(--muted)]">Sort</span>
              <select aria-label="Sort files" value={sort} onChange={(event) => setSort(event.target.value as FileSort)} className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
                <option value="recent">Recently changed</option>
                <option value="name">Name</option>
                <option value="size">Largest first</option>
              </select>
            </label>
          </div>
        </div>
      </header>

      <div className="mx-auto flex min-h-0 w-full max-w-6xl flex-1">
        <div className="min-w-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">
          {scanWarnings.length > 0 && (
            <div role="status" className="mb-4 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 text-sm">
              <p className="font-medium">Some locations were only partially scanned.</p>
              <ul className="mt-1 list-inside list-disc text-[var(--muted)]">
                {scanWarnings.map((warning) => <li key={warning}>{warning}</li>)}
              </ul>
            </div>
          )}
          {visibleFiles.length > 0 && (
            <div className="mb-4 flex items-center justify-between text-xs text-[var(--muted)]">
              <span>{visibleFiles.length} {visibleFiles.length === 1 ? 'file' : 'files'}{filter === 'image' ? ' · Photos' : ''}{filter === 'trash' ? ' · OG Trash (original files unchanged)' : ''}</span>
              {selectedItem && <button type="button" onClick={() => setSelectedId(null)} className="min-h-11 px-2 text-sm text-[var(--accent-ink)] lg:hidden">Close details</button>}
            </div>
          )}
          {loading && visibleFiles.length === 0 ? (
            <div role="status" className="flex min-h-48 flex-col items-center justify-center gap-3 text-sm text-[var(--muted)]">
              <LoaderCircle aria-hidden size={22} className="animate-spin" />
              Loading files…
            </div>
          ) : scanning && visibleFiles.length === 0 ? (
            <div role="status" className="flex min-h-48 flex-col items-center justify-center gap-3 text-sm text-[var(--muted)]">
              <ScanSearch aria-hidden size={24} className="animate-pulse" />
              <span>Scanning device files…</span>
              {scanProgress !== null && (
                <span role="status" className="text-xs tabular-nums text-[var(--muted)]">
                  {scanProgress.toLocaleString()} found so far
                </span>
              )}
            </div>
          ) : allFiles.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border-2)]">
              <EmptyState
                icon={HardDrive}
                art="files"
                tone={{ icon: 'var(--accent-files)', soft: 'var(--accent-files-soft)' }}
                hint={['JPG', 'PNG', 'PDF', 'ZIP']}
                title="No device files found"
                description={
                  onScanDevice
                    ? 'Your library will fill in automatically as OG gets access to your files.'
                    : 'Files added in this browser appear here.'
                }
                action={
                  onScanDevice
                    ? { label: scanning ? 'Scanning…' : 'Scan device', onClick: () => void scanDevice(), disabled: scanning }
                    : undefined
                }
              />
            </div>
          ) : filter === 'duplicates' ? (
            <section aria-label="Exact duplicate photos" className="space-y-4">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm text-[var(--muted)]">
                <div className="flex items-start gap-3">
                  <CopyCheck aria-hidden size={20} className="mt-0.5 shrink-0 text-[var(--accent-files)]" />
                  <p>Only photos with matching full SHA-256 content hashes are grouped. File names and sizes are never used as proof. Review each copy; Android will ask again before removal.</p>
                </div>
                <label className="mt-3 flex min-h-11 items-center gap-2 text-[var(--text)]">
                  <input
                    type="checkbox"
                    checked={includeHiddenDuplicates}
                    onChange={(event) => {
                      setIncludeHiddenDuplicates(event.target.checked);
                      if (!event.target.checked) {
                        setSelectedRemovalIds((current) => new Set([...current].filter((id) => !allFiles.find((item) => item.id === id)?.flags.hidden)));
                      }
                    }}
                  />
                  Include hidden photos in duplicate review
                </label>
              </div>
              {visibleDuplicateGroups.length === 0 ? (
                <div className="flex min-h-48 flex-col items-center justify-center text-center">
                  <CopyCheck aria-hidden size={24} className="mb-3 text-[var(--muted)]" />
                  <h2 className="font-medium">No exact duplicate photos found</h2>
                  <p className="mt-1 text-sm text-[var(--muted)]">We checked accessible photos with complete SHA-256 fingerprints.</p>
                </div>
              ) : (
                <>
                  {visibleDuplicateGroups.map((group) => {
                    const selectedInGroup = group.items.filter(({ id }) => selectedRemovalIds.has(id)).length;
                    return (
                      <article key={group.sha256} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h2 className="font-semibold">{group.items.length} identical photos</h2>
                          <span className="text-xs text-[var(--muted)]">{selectedInGroup} selected · keep at least 1</span>
                        </div>
                        <p className="mt-1 break-all font-mono text-xs text-[var(--muted)]">SHA-256 · {group.sha256}</p>
                        <ul className="mt-3 space-y-2">
                          {group.items.map((item) => (
                            <li key={item.id} className="flex min-h-12 items-center gap-3 rounded-lg bg-[var(--surface-2)] px-3 py-2">
                              <input
                                type="checkbox"
                                aria-label={`Select ${item.title} for removal`}
                                checked={selectedRemovalIds.has(item.id)}
                                onChange={() => toggleRemovalSelection(group.items, item.id)}
                              />
                              <Image aria-hidden size={18} className="shrink-0 text-[var(--accent-files)]" />
                              <span className="min-w-0 flex-1 truncate text-sm">{item.title || 'Untitled photo'}</span>
                              {item.flags.hidden && <span className="rounded-full bg-[var(--surface)] px-2 py-1 text-xs">Hidden</span>}
                              <span className="text-xs text-[var(--muted)]">{formatSize(item.size)}</span>
                            </li>
                          ))}
                        </ul>
                      </article>
                    );
                  })}
                  <div className="sticky bottom-2 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-lg">
                    <p className="text-sm">{selectedRemovalItems.length} selected for removal</p>
                    <button
                      type="button"
                      disabled={!canRemoveSelected || scanning}
                      onClick={() => setConfirmRemoval(true)}
                      className="min-h-11 rounded-lg bg-[var(--accent-files)] px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Review removal
                    </button>
                    {!canRemoveSelected && selectedRemovalItems.length > 0 && (
                      <p className="basis-full text-xs text-[var(--muted)]">Removal is available only for Android MediaStore photos.</p>
                    )}
                  </div>
                  {removalMessage && <p role="status" className="text-sm text-[var(--muted)]">{removalMessage}</p>}
                </>
              )}
            </section>
          ) : visibleFiles.length === 0 && filter === 'document' ? (
            <div className="mx-auto flex min-h-48 max-w-sm flex-col items-center justify-center text-center">
              <FileText aria-hidden size={24} className="mb-3 text-[var(--accent-files)]" />
              <h2 className="font-medium">No documents indexed yet</h2>
              <p className="mt-1 text-sm text-[var(--muted)]">
                PDFs and office files appear here automatically after a folder is allowed once. OG refreshes them on every launch.
              </p>
              {onAddDocumentFolder && (
                <button
                  type="button"
                  onClick={() => void addDocumentFolder()}
                  disabled={scanning}
                  className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg bg-[var(--accent-files)] px-4 text-sm font-semibold text-white disabled:opacity-60"
                >
                  <FolderPlus aria-hidden size={17} /> Allow a folder
                </button>
              )}
            </div>
          ) : visibleFiles.length === 0 ? (
            <div className="flex min-h-48 flex-col items-center justify-center text-center">
              <Archive aria-hidden size={24} className="mb-3 text-[var(--muted)]" />
              <h2 className="font-medium">{filter === 'hidden' ? 'No hidden files found' : 'No matching files'}</h2>
              <p className="mt-1 text-sm text-[var(--muted)]">
                {filter === 'hidden'
                  ? 'Hidden files in accessible locations appear here and are never removed automatically.'
                  : 'Try another category or title.'}
              </p>
            </div>
          ) : (
            <ul className={clsx(view === 'grid' ? (filter === 'image' ? 'grid grid-cols-2 gap-2 min-[420px]:grid-cols-3 sm:grid-cols-4 xl:grid-cols-6' : 'grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 sm:grid-cols-3 xl:grid-cols-4') : 'flex flex-col gap-2')}>
              {visibleFiles.map((item) => {
                const Icon = KIND_ICON[item.kind];
                const selected = selectedId === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      aria-pressed={selected}
                      aria-label={`${item.title || 'Untitled file'}, ${KIND_LABEL[item.kind]}`}
                      onClick={() => {
                        if (item.mime === 'application/pdf' && item.sourcePath) {
                          void openInReader(item);
                          return;
                        }
                        setSelectedId(selected ? null : item.id);
                      }}
                      onDoubleClick={() => {
                        if (item.sourcePath && item.kind !== 'image') void openInReader(item);
                      }}
                      className={clsx(
                        'group w-full rounded-xl border text-left transition-colors focus-visible:outline focus-visible:outline-[var(--focus-ring-width)] focus-visible:outline-[var(--focus-ring-color)]',
                        selected ? 'border-[var(--accent-files)] bg-[var(--selected)]' : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--hover)]',
                        view === 'grid' ? 'p-3' : 'flex min-h-16 items-center gap-3 px-3 py-2',
                      )}
                    >
                      {view === 'grid' && (item.kind === 'image' || item.kind === 'video' || item.mime === 'application/pdf') ? (
                        <span className="mb-3 block overflow-hidden rounded-lg">
                          <MediaArtwork item={item} shape={filter === 'image' ? 'square' : 'tile'} />
                        </span>
                      ) : (
                        <span className={clsx('flex shrink-0 items-center justify-center rounded-lg bg-[var(--accent-files-soft)] text-[var(--accent-files)]', view === 'grid' ? 'mb-3 aspect-[4/3] w-full' : 'h-11 w-11')}>
                          <Icon aria-hidden size={view === 'grid' ? 30 : 21} strokeWidth={1.6} />
                        </span>
                      )}
                      <span className={clsx('min-w-0', view === 'list' && 'flex-1')}>
                        <span className="block truncate text-sm font-medium">{item.title || 'Untitled file'}</span>
                        <span className="mt-1 flex items-center gap-2 text-xs text-[var(--muted)]">
                          <span>{KIND_LABEL[item.kind]}</span>
                          <span aria-hidden>·</span>
                          <span>{formatSize(item.size)}</span>
                          {item.flags.hidden && <span className="rounded-full bg-[var(--surface-2)] px-2 py-0.5">{String(item.metadata.hiddenReason ?? 'Hidden')}</span>}
                        </span>
                      </span>
                      {view === 'list' && <span className="hidden shrink-0 text-xs text-[var(--muted)] sm:block">{formatDate(item.modifiedAt)}</span>}
                    </button>
                    {view === 'grid' && filter === 'image' && selectedVisiblePhotoId === item.id && (
                      <div className="flex gap-1 px-1 pt-1">
                        <button type="button" onClick={() => void openInReader(item)} className="min-h-11 flex-1 rounded-lg text-xs font-medium text-[var(--accent-ink)] hover:bg-[var(--hover)]">Open photo</button>
                        <button type="button" onClick={() => useShareStore.getState().open(item)} className="min-h-11 w-11 rounded-lg text-[var(--accent-ink)] hover:bg-[var(--hover)]" aria-label={`Share ${item.title}`}><FileUp size={16} /></button>
                        {getPlatform().kind === 'capacitor' && item.sourcePath?.startsWith('content://media/') && (
                          <button type="button" onClick={() => setConfirmSinglePhotoDelete(true)} className="min-h-11 w-11 rounded-lg text-[var(--danger)] hover:bg-[var(--danger-soft)]" aria-label={`Delete ${item.title}`}><Trash2 size={16} /></button>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <div className="hidden min-h-0 lg:block">{detailPanel}</div>
      </div>

      {selectedItem && (
        <div className="fixed inset-0 z-50 flex flex-col pt-[var(--safe-area-top)] pl-[var(--safe-area-left)] pr-[var(--safe-area-right)] bg-[var(--surface)] lg:hidden">
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${selectedItem.title || 'File'} details`}
            className="min-h-0 flex-1 overflow-y-auto pb-[var(--safe-area-bottom)]"
          >
            {detailPanel}
          </div>
        </div>
      )}
      {readerDocument && (
        <DocumentReader
          item={readerDocument.item}
          bytes={readerDocument.bytes}
          initialPage={Number(readerDocument.item.metadata.readerPage) || 1}
          initialMarks={marksFrom(readerDocument.item)}
          initialCitations={citationsFrom(readerDocument.item)}
          onProgress={(page, marks, citations) => {
            void persistReading(readerDocument.item, page, marks, citations);
          }}
          onClose={(page, marks, citations) => {
            setReaderDocument(null);
            void persistReading(readerDocument.item, page, marks, citations);
          }}
        />
      )}
      {compare && (
        <div className="fixed inset-0 z-50 flex flex-col pt-[var(--safe-area-top)] pb-[var(--safe-area-bottom)] pl-[var(--safe-area-left)] pr-[var(--safe-area-right)] bg-[var(--bg)]">
          <header className="flex h-14 flex-none items-center gap-2 border-b border-[var(--border)] px-3">
            <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">Version comparison</h2>
            <button
              type="button"
              onClick={() => setCompare(null)}
              aria-label="Close comparison"
              className="flex h-11 w-11 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--hover)]"
            >
              <X size={18} />
            </button>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto p-4 font-mono text-xs leading-relaxed">
            {compare.lines.map((line, index) => (
              <div
                key={`${index}-${line.text.slice(0, 12)}`}
                className={
                  line.type === 'added'
                    ? 'bg-[var(--surface-2)] text-[var(--accent-ink)]'
                    : line.type === 'removed'
                      ? 'bg-[var(--danger-soft)] text-[var(--danger)]'
                      : 'text-[var(--muted)]'
                }
              >
                {line.type === 'added' ? '+' : line.type === 'removed' ? '-' : ' '} {line.text}
              </div>
            ))}
          </div>
        </div>
      )}
      {confirmSinglePhotoDelete && selectedItem && (
        <div className="fixed inset-0 z-[60] bg-[var(--scrim)]" role="presentation" onClick={() => setConfirmSinglePhotoDelete(false)}>
          <section role="dialog" aria-modal="true" aria-labelledby="delete-photo-title" className="absolute inset-x-4 bottom-4 mx-auto max-w-lg rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xl" onClick={(event) => event.stopPropagation()}>
            <h2 id="delete-photo-title" className="text-lg font-semibold">Delete photo?</h2>
            <p className="mt-2 text-sm text-[var(--muted)]">Android will ask for confirmation. The photo is removed from OG only after Android confirms deletion.</p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmSinglePhotoDelete(false)} className="min-h-11 rounded-lg border border-[var(--border)] px-4 text-sm">Cancel</button>
              <button type="button" disabled={scanning} onClick={() => void removeSinglePhoto()} className="min-h-11 rounded-lg bg-[var(--danger)] px-4 text-sm font-semibold text-white disabled:opacity-50">Continue to Android confirmation</button>
            </div>
          </section>
        </div>
      )}
      {confirmRemoval && (
        <div className="fixed inset-0 z-[60] bg-[var(--scrim)]" role="presentation" onClick={() => setConfirmRemoval(false)}>
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="remove-duplicates-title"
            className="absolute inset-x-4 bottom-4 mx-auto max-w-lg rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="remove-duplicates-title" className="text-lg font-semibold">Review selected photos</h2>
            <p className="mt-2 text-sm text-[var(--muted)]">
              {selectedRemovalItems.length} photo{selectedRemovalItems.length === 1 ? '' : 's'} will be sent to Android for confirmation. Nothing is removed unless you approve the system prompt.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmRemoval(false)} className="min-h-11 rounded-lg border border-[var(--border)] px-4 text-sm">Cancel</button>
              <button
                type="button"
                disabled={scanning || !canRemoveSelected}
                onClick={() => void removeSelectedDuplicates()}
                className="min-h-11 rounded-lg bg-[var(--accent-files)] px-4 text-sm font-semibold text-white disabled:opacity-50"
              >
                Continue to Android confirmation
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
