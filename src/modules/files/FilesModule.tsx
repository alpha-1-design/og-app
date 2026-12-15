import { clsx } from 'clsx';
import { EmptyState } from '../../components/ui/EmptyState';
import { ScrollRail } from '../../components/ScrollRail';
import {
  Archive,
  AudioLines,
  BookOpen,
  FileText,
  FolderOpen,
  FolderPlus,
  MoreVertical,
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
  Check,
  CheckCheck,
  FileUp,
  Wifi,
  Pencil,
  Trash2,
  RotateCcw,
  Info,
  Wallpaper,
} from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type UIEvent } from 'react';
import type { LucideIcon } from 'lucide-react';
import { deviceScanner } from '../../platform/capacitor/deviceScanner';
import { getPlatform } from '../../platform/runtime';
import { entryFrom, usePlayerStore } from '../../store/usePlayerStore';
import { groupDuplicates } from '../../services/discovery/duplicates';
import { onScanProgress } from '../../services/deviceLibrary';
import { useLibraryStore } from '../../store/useLibraryStore';
import { useShareStore } from '../../store/useShareStore';
import { useNearbyStore } from '../../store/useNearbyStore';
import { PhotoViewer } from './PhotoViewer';
import { MediaArtwork } from '../media/MediaArtwork';
import {
  bookmarksFrom,
  highlightsFrom,
  marksFrom,
  withBookmarks,
  withHighlights,
  withReadingState,
  type ReadingBookmark,
  type ReadingHighlight,
  type ReadingMark,
} from '../documents/readingMarks';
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
import type { DocumentFolderScan } from '../../services/deviceLibrary';
import { isOgTrashed, moveToOgTrash, restoreFromOgTrash } from '../../services/trash';
import { RenameDialog } from '../../components/ui/RenameDialog';
import { formatDate, formatSize } from './format';
import { isEpubFile, isTextFile } from './fileText';
import { matchesSearch } from '../../services/search/fields';
import { TextViewer } from './TextViewer';
import { EpubReader } from './EpubReader';
import { FileInfoSheet } from './FileInfoSheet';
import { WallpaperSheet } from './WallpaperSheet';
import { LocationChips } from '../../components/filters/LocationChips';
import { FolderBrowser } from './FolderBrowser';
import { buildFolderTree, matchesFolder, volumeIdOf, volumesForItems } from '../../services/storageVolumes';
import { useStorageVolumesStore } from '../../store/useStorageVolumesStore';

type FileFilter = 'all' | 'image' | 'video' | 'audio' | 'document' | 'archive' | 'folders' | 'hidden' | 'duplicates' | 'trash';
type FileSort = 'recent' | 'name' | 'size';
type ViewMode = 'grid' | 'list';
type FileItem = OgItem & { kind: Exclude<OgItem['kind'], 'note'> };

interface FilesModuleProps {
  items: OgItem[];
  loading?: boolean;
  initialItemId?: string | null;
  onItemOpened?: () => void;
  onScanDevice?: () => Promise<number>;
  onAddDocumentFolder?: () => Promise<DocumentFolderScan>;
  discoveredDownloads?: OgItem[];
  onDismissDownloads?: () => void;
}

const FILTERS: Array<{ id: FileFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'image', label: 'Photos' },
  { id: 'video', label: 'Videos' },
  { id: 'audio', label: 'Audio' },
  { id: 'document', label: 'Documents' },
  { id: 'archive', label: 'Archives' },
  { id: 'folders', label: 'Folders' },
  { id: 'hidden', label: 'Hidden' },
  { id: 'duplicates', label: 'Duplicates' },
  { id: 'trash', label: 'OG Trash' },
];

/** ZIP is the only archive OG can extract itself. */
function isZipArchive(item: OgItem): boolean {
  const mime = (item.mime ?? '').toLowerCase();
  return mime.includes('zip') || item.title.toLowerCase().endsWith('.zip');
}

function isApkFile(item: OgItem): boolean {
  return (item.mime ?? '').toLowerCase().includes('package-archive') || item.title.toLowerCase().endsWith('.apk');
}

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

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Files could not be scanned. Please try again.';
}

// pdfjs weighs ~1 MB minified; the reader is code-split so it stays out of the main chunk.
const DocumentReader = lazy(() =>
  import('../documents/DocumentReader').then(({ DocumentReader }) => ({ default: DocumentReader })),
);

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
  const [copyingToSd, setCopyingToSd] = useState(false);
  const [confirmMoveToSd, setConfirmMoveToSd] = useState<OgItem[] | null>(null);
  const [folderNotice, setFolderNotice] = useState<DocumentFolderScan | null>(null);
  const [allFilesAccess, setAllFilesAccess] = useState<boolean | null>(null);
  const [includeHiddenDuplicates, setIncludeHiddenDuplicates] = useState(false);
  const [selectedRemovalIds, setSelectedRemovalIds] = useState<Set<string>>(() => new Set());
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const [confirmSinglePhotoDelete, setConfirmSinglePhotoDelete] = useState<FileItem | null>(null);
  const [confirmPermanentDelete, setConfirmPermanentDelete] = useState<OgItem[] | null>(null);
  const [confirmTrash, setConfirmTrash] = useState<OgItem | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [chipsHidden, setChipsHidden] = useState(false);
  const [actionItem, setActionItem] = useState<FileItem | null>(null);
  const [renameItem, setRenameItem] = useState<FileItem | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [selectionIds, setSelectionIds] = useState<Set<string>>(() => new Set());
  const [renderLimit, setRenderLimit] = useState(60);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const longPressTimer = useRef<number | null>(null);
  const longPressFired = useRef(false);
  const lastScrollTop = useRef(0);
  const contentScrollRef = useRef<HTMLDivElement | null>(null);
  const [removalMessage, setRemovalMessage] = useState<string | null>(null);
  const [readerDocument, setReaderDocument] = useState<{ item: OgItem; bytes: ArrayBuffer | null } | null>(null);
  const [readerError, setReaderError] = useState<string | null>(null);
  const [textItem, setTextItem] = useState<FileItem | null>(null);
  const [epubItem, setEpubItem] = useState<FileItem | null>(null);
  const [extractingId, setExtractingId] = useState<string | null>(null);
  const [infoItem, setInfoItem] = useState<{ item: FileItem; message?: string } | null>(null);
  const [wallpaperItem, setWallpaperItem] = useState<FileItem | null>(null);
  const readingSaveQueue = useRef(Promise.resolve());

  // A failed delete must not leave a red banner hanging around after the user
  // has left the file behind.
  useEffect(() => {
    if (!scanError) return undefined;
    const timer = window.setTimeout(() => setScanError(null), 7000);
    return () => window.clearTimeout(timer);
  }, [scanError]);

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

  /** Hands the file to whichever installed app owns the format (Office, EPUB reader…). */
  const openExternally = async (item: FileItem) => {
    if (!item.sourcePath) {
      setInfoItem({ item, message: 'This file has no readable location.' });
      return;
    }
    try {
      await deviceScanner.openFile(item.sourcePath, item.mime || 'application/octet-stream');
    } catch (error) {
      setInfoItem({
        item,
        message: error instanceof Error ? error.message : 'No installed app can open this file format.',
      });
    }
  };

  /** One open path for every file kind, so no format ever ends in a dead end. */
  const openItem = (item: FileItem) => {
    if (!item.sourcePath) {
      // Nothing to hand to a viewer; the details panel is the useful answer.
      setSelectedId(item.id);
      return;
    }
    if (item.kind === 'image') {
      openPhoto(item);
      return;
    }
    if (item.mime === 'application/pdf') {
      void openInReader(item);
      return;
    }
    if (isEpubFile(item)) {
      setEpubItem(item);
      return;
    }
    if (isTextFile(item)) {
      setTextItem(item);
      return;
    }
    if (item.kind === 'audio' || item.kind === 'video') {
      const entry = entryFrom(item);
      usePlayerStore.getState().play(entry, [entry]);
      return;
    }
    void openExternally(item);
  };

  const persistReading = (
    item: OgItem,
    page: number,
    marks: ReadingMark[],
    citations: CitationEntry[],
    bookmarks: ReadingBookmark[],
    highlights: ReadingHighlight[],
  ) => {
    const save = readingSaveQueue.current.catch(() => undefined).then(async () => {
      const latest = useLibraryStore.getState().items.find((entry) => entry.id === item.id) ?? item;
      const mergedCitations = citationsFrom(latest);
      for (const citation of citations) {
        if (!mergedCitations.some((entry) => entry.createdAt === citation.createdAt && entry.style === citation.style && entry.text === citation.text)) {
          mergedCitations.push(citation);
        }
      }
      const withBookmarkState = withBookmarks(latest, bookmarks);
      const withHighlightState = withHighlights(withBookmarkState, highlights);
      const stored = mergedCitations.reduce(withCitation, withReadingState(withHighlightState, page, marks));
      await useLibraryStore.getState().upsertItem(stored);
    });
    readingSaveQueue.current = save.catch(() => undefined);
    return save;
  };

  const [viewerId, setViewerId] = useState<string | null>(null);
  const [integrity, setIntegrity] = useState<{ itemId: string; report: IntegrityReport } | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [compare, setCompare] = useState<{ against: string; lines: DiffLine[] } | null>(null);
  useBackClose(() => setSelectedId(null), selectedId !== null);
  useBackClose(() => setViewerId(null), viewerId !== null);
  useBackClose(() => setCompare(null), compare !== null);
  useBackClose(() => setConfirmRemoval(false), confirmRemoval);
  useBackClose(() => setConfirmPermanentDelete(null), confirmPermanentDelete !== null);
  useBackClose(() => setConfirmTrash(null), confirmTrash !== null);
  useBackClose(() => setMenuOpen(false), menuOpen);
  useBackClose(() => setConfirmSinglePhotoDelete(null), confirmSinglePhotoDelete !== null);
  useBackClose(() => setActionItem(null), actionItem !== null);
  useBackClose(() => setConfirmMoveToSd(null), confirmMoveToSd !== null);

  const audit = (action: string, itemId: string, detail: string) =>
    void appendAudit(getPlatform().database, { action, itemId, detail }).catch(() => undefined);

  const runInspection = async (target: OgItem) => {
    if (!target.sourcePath) return;
    setInspecting(true);
    try {
      const bytes = await getPlatform().filesystem.readUriBytes(target.sourcePath);
      const report = inspectBytes(bytes, target);
      setIntegrity({ itemId: target.id, report });
      setReaderError(null);
      audit('inspect', target.id, report.status);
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
  const nativeVolumes = useStorageVolumesStore((state) => state.volumes);
  const storageVolumes = useMemo(
    () => volumesForItems(allFiles.filter((item) => !isOgTrashed(item)), nativeVolumes),
    [allFiles, nativeVolumes],
  );
  const folderFiles = useMemo(
    () => allFiles.filter((item) =>
      !isOgTrashed(item)
      && (volumeFilter === 'all' || volumeIdOf(item) === volumeFilter)),
    [allFiles, volumeFilter],
  );
  const folderSections = useMemo(
    () => storageVolumes.map((volume) => ({
      volume,
      nodes: buildFolderTree(folderFiles.filter((item) => volumeIdOf(item) === volume.id)),
    })),
    [folderFiles, storageVolumes],
  );
  const files = useMemo(() => allFiles.filter((item) => !item.flags.hidden && !isOgTrashed(item)), [allFiles]);
  // Every folder the scan touched, app-private ones included (WhatsApp, Telegram…).
  const folderGroups = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of files) {
      const path = String(item.metadata.relativePath ?? '').trim();
      if (!path) continue;
      counts.set(path, (counts.get(path) ?? 0) + 1);
    }
    return [...counts.entries()]
      .map(([path, count]) => ({ path, count, name: path.split('/').filter(Boolean).pop() ?? path }))
      .sort((left, right) => right.count - left.count || left.path.localeCompare(right.path));
  }, [files]);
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
      .filter((item) => matchesFolder(item, folderFilter === 'all' ? '' : folderFilter))
      .filter((item) => volumeFilter === 'all' || volumeIdOf(item) === volumeFilter)
      .filter((item) => matchesSearch(item, normalizedQuery))
      .sort((left, right) => sort === 'name'
        ? left.title.localeCompare(right.title)
        : sort === 'size'
          ? right.size - left.size
          : right.modifiedAt - left.modifiedAt);
  }, [allFiles, files, filter, folderFilter, query, sort, visibleDuplicateGroups, volumeFilter]);
  const selectedItem = allFiles.find((item) => item.id === selectedId);
  const viewerPhotos = useMemo(
    () => visibleFiles.filter((item): item is FileItem => item.kind === 'image' && Boolean(item.sourcePath)),
    [visibleFiles],
  );
  const openPhoto = (item: OgItem) => {
    if (!item.sourcePath) return;
    setViewerId(item.id);
  };
  // Rendering every device photo at once is what made the whole app crawl on a
  // library of thousands; the grid grows in pages as the user scrolls.
  const PAGE_SIZE = 60;
  const shownFiles = useMemo(() => visibleFiles.slice(0, renderLimit), [visibleFiles, renderLimit]);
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
      await onScanDevice();
    } catch (error) {
      setScanError(getErrorMessage(error));
    } finally {
      stopProgress();
      setScanning(false);
      setScanProgress(null);
    }
  }, [onScanDevice]);
  useEffect(() => {
    if (getPlatform().kind !== 'capacitor' || !onScanDevice) return;
    let active = true;
    void deviceScanner
      .hasAllFilesAccess()
      .then((granted) => {
        if (active) setAllFilesAccess(granted);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [onScanDevice]);

  const enableAllFilesAccess = useCallback(async () => {
    if (!onScanDevice) return;
    setScanning(true);
    setScanError(null);
    setFolderNotice(null);
    try {
      const granted = await deviceScanner.requestAllFilesAccess();
      setAllFilesAccess(granted);
      if (!granted) {
        setScanError('All files access is still off. Turn it on for OG in Android settings, then scan again.');
        return;
      }
      await onScanDevice();
    } catch (error) {
      setScanError(getErrorMessage(error));
    } finally {
      setScanning(false);
    }
  }, [onScanDevice]);

  const addDocumentFolder = useCallback(async () => {
    if (!onAddDocumentFolder) return;
    setScanning(true);
    setScanError(null);
    setFolderNotice(null);
    try {
      const result = await onAddDocumentFolder();
      if (result.cancelled) return;
      setFolderNotice(result);
      // The point of allowing a folder is to reach its books; land on them.
      if (result.count > 0) setFilter('document');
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

  const removeSinglePhoto = async (target: FileItem) => {
    if (!isDeletableDevicePath(target.sourcePath)) return;
    setScanning(true);
    try {
      await deleteDeviceFile(target);
    } catch (error) {
      setScanError(getErrorMessage(error));
    } finally {
      setScanning(false);
      setConfirmSinglePhotoDelete(null);
    }
  };

  const toggleSelection = (item: FileItem) => {
    setSelectionIds((current) => {
      const next = new Set(current);
      if (next.has(item.id)) next.delete(item.id);
      else next.add(item.id);
      return next;
    });
  };

  const selectedFiles = visibleFiles.filter((item) => selectionIds.has(item.id));
  const selectedSize = selectedFiles.reduce((sum, item) => sum + (Number(item.size) || 0), 0);

  const deleteSelectedFiles = async () => {
    if (selectedFiles.length === 0) return;
    const media = selectedFiles.filter((item) => item.sourcePath?.startsWith('content://media/'));
    const kept = selectedFiles.filter((item) => !media.includes(item));
    setScanning(true);
    setScanError(null);
    try {
      if (media.length > 0) {
        const result = await deviceScanner.requestMediaDelete({ uris: media.map((item) => item.sourcePath!) });
        if (!result.deleted) {
          setRemovalMessage('Deletion canceled.');
          return;
        }
      }
      for (const item of media) await useLibraryStore.getState().removeItem(item.id);
      for (const item of kept) await useLibraryStore.getState().upsertItem(moveToOgTrash(item));
      setSelectionIds(new Set());
      setSelecting(false);
      setRemovalMessage(
        `Removed ${media.length} from the device${kept.length > 0 ? ` and moved ${kept.length} to OG Trash` : ''}.`,
      );
    } catch (error) {
      setScanError(getErrorMessage(error));
    } finally {
      setScanning(false);
    }
  };

  /**
   * Android cannot silently write to an SD card. SAF asks for one destination
   * folder, then OG streams copies there and keeps the originals intact.
   */
  const copyItemsToSd = async (targets: OgItem[], move = false) => {
    if (getPlatform().kind !== 'capacitor') {
      setScanError('Copying to a memory card is available in the Android app.');
      return;
    }
    const entries = targets.flatMap((item, sourceIndex) => {
      const uri = item.sourcePath;
      if (!uri) return [];
      return [{
        sourceIndex,
        uri,
        name: item.title || 'file',
        mime: item.mime || 'application/octet-stream',
      }];
    });
    const files = entries.map((entry) => ({ uri: entry.uri, name: entry.name, mime: entry.mime }));
    if (files.length === 0) {
      setScanError('Only files stored on this device can be copied to a card.');
      return;
    }
    setCopyingToSd(true);
    setScanError(null);
    setRemovalMessage(null);
    try {
      const folder = await deviceScanner.chooseWritableFolder();
      if (folder.cancelled || !folder.granted || !folder.folder) return;
      const result = await deviceScanner.copyToFolder(files, folder.folder);
      const copiedItems = result.copiedIndexes
        .map((index) => targets[entries[index]?.sourceIndex ?? -1])
        .filter((item): item is OgItem => Boolean(item));
      let deleted = 0;
      const undeleted: string[] = [];
      if (move) {
        for (const item of copiedItems) {
          const uri = item.sourcePath;
          if (!uri) continue;
          try {
            if (isMediaStorePath(item)) {
              const response = await deviceScanner.requestMediaDelete({ uris: [uri] });
              if (!response.deleted) throw new Error('Deletion canceled.');
            } else if (!await deviceScanner.deleteFile(uri)) {
              throw new Error('The original could not be deleted.');
            }
            await useLibraryStore.getState().removeItem(item.id);
            deleted += 1;
          } catch {
            undeleted.push(item.title || 'file');
          }
        }
      }
      if (result.copied > 0) {
        setSelectionIds(new Set());
        setSelecting(false);
        setSelectedId((current) => (current && copiedItems.some((item) => item.id === current) ? null : current));
        const destination = folder.label || 'that folder';
        if (move && deleted === copiedItems.length && copiedItems.length > 0) {
          setRemovalMessage(`Moved ${deleted} file${deleted === 1 ? '' : 's'} to ${destination}.`);
        } else if (move && deleted > 0) {
          setRemovalMessage(`Copied ${result.copied} file${result.copied === 1 ? '' : 's'} to ${destination}; deleted ${deleted} original${deleted === 1 ? '' : 's'}. ${undeleted.length} original${undeleted.length === 1 ? '' : 's'} kept.`);
        } else {
          setRemovalMessage(`Copied ${result.copied} file${result.copied === 1 ? '' : 's'} to ${destination}. Originals kept.`);
        }
      }
      if (undeleted.length > 0) {
        setScanError(`Copies are safe, but these originals stayed put: ${undeleted.slice(0, 2).join(', ')}${undeleted.length > 2 ? ` (+${undeleted.length - 2} more)` : ''}`);
      } else if (result.errors.length > 0) {
        setScanError(`${result.errors.slice(0, 2).join(' · ')}${result.errors.length > 2 ? ` (+${result.errors.length - 2} more)` : ''}`);
      } else if (result.copied === 0) {
        setScanError('No files were copied.');
      }
      setConfirmMoveToSd(null);
    } catch (error) {
      setScanError(getErrorMessage(error));
    } finally {
      setCopyingToSd(false);
    }
  };

  const cancelLongPress = () => {
    if (longPressTimer.current !== null) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const beginLongPress = (item: FileItem) => {
    longPressFired.current = false;
    cancelLongPress();
    longPressTimer.current = window.setTimeout(() => {
      longPressTimer.current = null;
      longPressFired.current = true;
      setActionItem(item);
    }, 450);
  };

  // Only real gallery rows go through Android's media confirmation. A document
  // row in MediaStore.Files (`content://media/external/file/…`) is deleted by
  // path instead, because createDeleteRequest refuses non-media items.
  const isMediaStorePath = (item: OgItem | undefined) =>
    /^content:\/\/media\/external\/(images|video|audio)\//.test(item?.sourcePath ?? '');

  /**
   * Everything the scanner exposes is deletable: the native bridge resolves the
   * FileProvider, SAF document and MediaStore shapes itself, and reports an
   * all-files-access problem instead of pretending the file belongs elsewhere.
   */
  const isDeletableDevicePath = (uri: string | undefined) =>
    Boolean(uri && (uri.startsWith('content://') || uri.startsWith('file://')));

  const canDeleteFromDevice = (item: OgItem | undefined) =>
    getPlatform().kind === 'capacitor' && isDeletableDevicePath(item?.sourcePath);

  /**
   * Gallery media goes through Android's own confirmation dialog so it lands in
   * the system trash. Everything else we found on storage (documents, books,
   * archives) is deleted directly after OG's own confirmation.
   */
  const deleteDeviceFile = async (item: OgItem): Promise<boolean> => {
    const uri = item.sourcePath;
    if (!uri || !isDeletableDevicePath(uri)) {
      throw new Error('This file cannot be deleted from OG. Its storage location is read-only.');
    }
    if (isMediaStorePath(item)) {
      const result = await deviceScanner.requestMediaDelete({ uris: [uri] });
      if (!result.deleted) {
        setRemovalMessage('Deletion canceled.');
        return false;
      }
    } else {
      const deleted = await deviceScanner.deleteFile(uri);
      if (!deleted) {
        setRemovalMessage('The file could not be deleted. It may be read-only, or OG needs All files access.');
        return false;
      }
    }
    await useLibraryStore.getState().removeItem(item.id);
    setSelectedId((current) => (current === item.id ? null : current));
    setRemovalMessage('Deleted.');
    return true;
  };

  /** Extracts a ZIP next to the archive and tells the user where it landed. */
  const extractZip = async (item: FileItem) => {
    if (!item.sourcePath) return;
    setExtractingId(item.id);
    setScanError(null);
    setRemovalMessage(null);
    try {
      const result = await deviceScanner.extractArchive(item.sourcePath);
      setRemovalMessage(
        result.count > 0
          ? `Extracted ${result.count} file${result.count === 1 ? '' : 's'} to ${result.folder}. Refresh the library to see them.`
          : 'The archive was empty.',
      );
    } catch (error) {
      setScanError(getErrorMessage(error));
    } finally {
      setExtractingId(null);
    }
  };

  /** Writes an edited copy into Pictures/OG and adds it to the library. */
  const saveEditedCopy = async (dataUrl: string, original: OgItem): Promise<OgItem | null> => {
    if (getPlatform().kind !== 'capacitor') return null;
    const base = (original.title || 'photo').replace(/\.[^.]+$/, '').slice(0, 40) || 'photo';
    const saved = await deviceScanner.saveImage(dataUrl, `OG_${base}_${Date.now()}.jpg`);
    const now = Date.now();
    const item: OgItem = {
      id: saved.id,
      kind: 'image',
      title: saved.name,
      mime: 'image/jpeg',
      size: saved.size,
      blobKey: null,
      sourcePath: saved.uri,
      sourceDevice: original.sourceDevice || 'device',
      createdAt: now,
      modifiedAt: now,
      tags: [...original.tags],
      collections: [],
      flags: { pinned: false, hidden: false, vault: false },
      metadata: { relativePath: 'Pictures/OG', volume: 'external_primary', editedFrom: original.id, description: original.metadata.description },
    };
    await useLibraryStore.getState().upsertItem(item);
    setRemovalMessage('Saved a copy to Pictures/OG.');
    return item;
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
        setRemovalMessage('Deletion canceled.');
      } else {
        await Promise.all(result.ids.map((id) => useLibraryStore.getState().removeItem(id)));
        setRemovalMessage(`Deleted ${result.ids.length} photo${result.ids.length === 1 ? '' : 's'}.`);
        setSelectedRemovalIds(new Set());
      }
    } catch (error) {
      setScanError(getErrorMessage(error));
    } finally {
      setScanning(false);
      setConfirmRemoval(false);
    }
  };

  // Hide the category row while reading downwards and bring it back the moment
  // the list is scrolled up again.
  const handleContentScroll = (event: UIEvent<HTMLDivElement>) => {
    const top = event.currentTarget.scrollTop;
    const previous = lastScrollTop.current;
    lastScrollTop.current = top;
    if (top <= 8) {
      setChipsHidden(false);
      return;
    }
    if (top - previous > 4) setChipsHidden(true);
    else if (previous - top > 4) setChipsHidden(false);
  };

  const permanentlyDelete = async (targets: OgItem[]) => {
    if (targets.length === 0) return;
    setScanning(true);
    setScanError(null);
    try {
      const media = targets.filter((item) => item.sourcePath?.startsWith('content://media/'));
      if (media.length > 0) {
        const result = await deviceScanner.requestMediaDelete({ uris: media.map((item) => item.sourcePath!) });
        if (!result.deleted) {
          setRemovalMessage('Deletion canceled.');
          return;
        }
      }
      await Promise.all(targets.map((item) => useLibraryStore.getState().removeItem(item.id)));
      setSelectedId(null);
      setRemovalMessage(`Permanently deleted ${targets.length} ${targets.length === 1 ? 'file' : 'files'}.`);
    } catch (error) {
      setScanError(getErrorMessage(error));
    } finally {
      setScanning(false);
      setConfirmPermanentDelete(null);
    }
  };

  useEffect(() => {
    setRenderLimit(PAGE_SIZE);
  }, [filter, query, folderFilter, volumeFilter, sort, view]);

  useEffect(() => {
    const node = loadMoreRef.current;
    if (!node || renderLimit >= visibleFiles.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setRenderLimit((value) => value + PAGE_SIZE);
      },
      { rootMargin: '800px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [renderLimit, visibleFiles.length]);

  // Scanning on every visit made entering Files slow on the whole device; the
  // session scan already refreshes the library, so only an empty library asks
  // for a fresh scan here.
  const scannedFor = useRef<unknown>(null);
  useEffect(() => {
    if (loading || allFiles.length > 0 || !onScanDevice) return;
    if (scannedFor.current === onScanDevice) return;
    scannedFor.current = onScanDevice;
    void scanDevice();
  }, [allFiles.length, loading, onScanDevice, scanDevice]);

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
      {selectedItem.kind === 'image' && selectedItem.sourcePath ? (
        <button
          type="button"
          onClick={() => openPhoto(selectedItem)}
          aria-label={`View ${selectedItem.title || 'photo'} full screen`}
          className="mb-5 block w-full overflow-hidden rounded-xl border border-[var(--border)]"
        >
          <MediaArtwork item={selectedItem} shape="banner" />
        </button>
      ) : selectedItem.kind === 'video' || selectedItem.kind === 'audio' || selectedItem.mime === 'application/pdf' ? (
        <div className="mb-5 w-full overflow-hidden rounded-xl border border-[var(--border)]">
          <MediaArtwork item={selectedItem} shape="banner" />
        </div>
      ) : (
        <div className="mb-5 flex aspect-[4/3] items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)]">
          {(() => {
            const Icon = KIND_ICON[selectedItem.kind];
            return <Icon aria-hidden size={42} strokeWidth={1.4} className="text-[var(--accent-files)]" />;
          })()}
        </div>
      )}
      <h3 className="break-words text-base font-semibold">{selectedItem.title || 'Untitled file'}</h3>
      <p className="mt-1 text-sm text-[var(--muted)]">{KIND_LABEL[selectedItem.kind]}</p>
      {selectedItem.metadata.kindInferredFromExtension === true && (
        <p className="mt-2 text-xs text-[var(--muted)]">
          Classified from the filename because the provider did not identify its type. Playback support depends on this device and its codecs.
        </p>
      )}
      {selectedItem.sourcePath && (
        <button
          type="button"
          onClick={() => openItem(selectedItem)}
          className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-[var(--accent-files)] bg-[var(--accent-files-soft)] px-3 text-sm font-medium"
        >
          <BookOpen aria-hidden size={16} />
          {selectedItem.kind === 'image'
            ? 'View photo'
            : selectedItem.mime === 'application/pdf'
              ? 'Open in reader'
              : isEpubFile(selectedItem)
                ? 'Read book'
                : isTextFile(selectedItem)
                  ? 'Read text'
                  : isApkFile(selectedItem)
                    ? 'Install app'
                    : 'Open file'}
        </button>
      )}
      <div className="mt-4 grid grid-cols-2 gap-2">
        {selectedItem.kind === 'image' && selectedItem.sourcePath && (
          <button
            type="button"
            onClick={() => setWallpaperItem(selectedItem)}
            className="col-span-2 inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm"
          >
            <Wallpaper aria-hidden size={15} /> Set as wallpaper
          </button>
        )}
        {selectedItem.sourcePath && (
          <button
            type="button"
            disabled={copyingToSd}
            onClick={() => void copyItemsToSd([selectedItem])}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm disabled:opacity-50"
          >
            <FolderPlus aria-hidden size={15} /> {copyingToSd ? 'Copying…' : 'Copy to SD'}
          </button>
        )}
        {selectedItem.sourcePath && canDeleteFromDevice(selectedItem) && (
          <button
            type="button"
            disabled={copyingToSd}
            onClick={() => setConfirmMoveToSd([selectedItem])}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm disabled:opacity-50"
          >
            Move to SD
          </button>
        )}
        <button type="button" onClick={() => useShareStore.getState().open(selectedItem)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm">
          <FileUp aria-hidden size={15} /> Share
        </button>
        <button type="button" onClick={() => setRenameItem(selectedItem)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm">
          <Pencil aria-hidden size={15} /> Rename
        </button>
        <button type="button" onClick={() => setInfoItem({ item: selectedItem })} className="col-span-2 inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm">
          <Info aria-hidden size={15} /> File info and share
        </button>
        {isZipArchive(selectedItem) && (
          <button
            type="button"
            disabled={extractingId === selectedItem.id}
            onClick={() => void extractZip(selectedItem)}
            className="col-span-2 inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm disabled:opacity-50"
          >
            <Archive aria-hidden size={15} /> {extractingId === selectedItem.id ? 'Extracting…' : 'Extract here'}
          </button>
        )}
        {isOgTrashed(selectedItem) ? (
          <>
            <button type="button" onClick={() => updateSelected(restoreFromOgTrash(selectedItem))} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm">
              <RotateCcw aria-hidden size={15} /> Restore
            </button>
            <button type="button" onClick={() => setConfirmPermanentDelete([selectedItem])} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[var(--danger)] px-3 text-sm text-[var(--danger)]">
              <Trash2 aria-hidden size={15} /> Delete permanently
            </button>
          </>
        ) : (
          <>
            {/* Reversible first: the photo stays on the device and OG Trash keeps it. */}
            <button type="button" onClick={() => setConfirmTrash(selectedItem)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm">
              <Trash2 aria-hidden size={15} /> Move to OG Trash
            </button>
            {canDeleteFromDevice(selectedItem) && (
              <button type="button" onClick={() => setConfirmSinglePhotoDelete(selectedItem)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[var(--danger)] px-3 text-sm text-[var(--danger)]">
                <Trash2 aria-hidden size={15} /> Delete {KIND_LABEL[selectedItem.kind].toLowerCase()} from device
              </button>
            )}
          </>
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
      <ScrollRail targetRef={contentScrollRef} label="Files" refreshKey={`${visibleFiles.length}:${filter}`} />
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
      <header className="relative flex-none border-b border-[var(--border)] px-4 pb-2 pt-3 sm:px-6">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3">
              <Search aria-hidden size={17} className="shrink-0 text-[var(--muted)]" />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label="Filter files by title"
                placeholder="Search files"
                className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[var(--muted-2)]"
              />
              {query && (
                <button type="button" aria-label="Clear title filter" onClick={() => setQuery('')} className="flex h-9 w-9 items-center justify-center rounded-md text-[var(--muted)] hover:bg-[var(--hover)]">
                  <X aria-hidden size={15} />
                </button>
              )}
            </div>
            <div role="group" aria-label="Layout" className="flex shrink-0 rounded-lg border border-[var(--border)] p-0.5">
              <button
                type="button"
                aria-label="Grid view"
                aria-pressed={view === 'grid'}
                onClick={() => setView('grid')}
                className={clsx('flex h-10 w-10 items-center justify-center rounded-md focus-visible:outline focus-visible:outline-[var(--focus-ring-width)] focus-visible:outline-[var(--focus-ring-color)]', view === 'grid' ? 'bg-[var(--selected)] text-[var(--text)]' : 'text-[var(--muted)] hover:bg-[var(--hover)]')}
              >
                <Grid2X2 aria-hidden size={17} />
              </button>
              <button
                type="button"
                aria-label="List view"
                aria-pressed={view === 'list'}
                onClick={() => setView('list')}
                className={clsx('flex h-10 w-10 items-center justify-center rounded-md focus-visible:outline focus-visible:outline-[var(--focus-ring-width)] focus-visible:outline-[var(--focus-ring-color)]', view === 'list' ? 'bg-[var(--selected)] text-[var(--text)]' : 'text-[var(--muted)] hover:bg-[var(--hover)]')}
              >
                <List aria-hidden size={17} />
              </button>
            </div>
            <div className="relative shrink-0">
              <button
                type="button"
                aria-label="More file options"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((open) => !open)}
                className={clsx('flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--border)]', menuOpen ? 'bg-[var(--selected)] text-[var(--text)]' : 'bg-[var(--surface)] text-[var(--muted)] hover:bg-[var(--hover)]')}
              >
                <MoreVertical aria-hidden size={18} />
              </button>
              {menuOpen && (
                <>
                  <button type="button" tabIndex={-1} aria-label="Close file options" onClick={() => setMenuOpen(false)} className="fixed inset-0 z-40 cursor-default" />
                  <div role="menu" aria-label="File options" className="absolute right-0 top-full z-50 mt-2 w-72 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-xl">
                    <div className="flex flex-col gap-3">
                      {storageVolumes.length > 1 && (
                        <label className="flex flex-col gap-1 text-xs font-medium text-[var(--muted)]">
                          <span>Media storage</span>
                          <select
                            aria-label="Filter by storage location"
                            value={volumeFilter}
                            onChange={(event) => setVolumeFilter(event.target.value)}
                            className="min-h-11 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--text)]"
                          >
                            <option value="all">All storage locations</option>
                            {storageVolumes.map((volume) => (
                              <option key={volume.id} value={volume.id}>{volume.label}</option>
                            ))}
                          </select>
                        </label>
                      )}
                      {folderGroups.length > 0 && (
                        <label className="flex flex-col gap-1 text-xs font-medium text-[var(--muted)]">
                          <span>Folder</span>
                          <select
                            aria-label="Filter by device folder"
                            value={folderFilter}
                            onChange={(event) => setFolderFilter(event.target.value)}
                            className="min-h-11 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--text)]"
                          >
                            <option value="all">All folders</option>
                            {folderGroups.map((folder) => (
                              <option key={folder.path} value={folder.path}>{folder.path}</option>
                            ))}
                          </select>
                        </label>
                      )}
                      <label className="flex flex-col gap-1 text-xs font-medium text-[var(--muted)]">
                        <span>Sort</span>
                        <select
                          aria-label="Sort files"
                          value={sort}
                          onChange={(event) => setSort(event.target.value as FileSort)}
                          className="min-h-11 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-sm text-[var(--text)]"
                        >
                          <option value="recent">Recently changed</option>
                          <option value="name">Name</option>
                          <option value="size">Largest first</option>
                        </select>
                      </label>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuOpen(false);
                          useNearbyStore.getState().openReceive();
                        }}
                        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-sm font-medium hover:bg-[var(--hover)]"
                      >
                        <Wifi aria-hidden size={16} />
                        Receive files nearby
                      </button>
                      {onScanDevice && (
                        <button
                          type="button"
                          role="menuitem"
                          disabled={scanning}
                          onClick={() => {
                            setMenuOpen(false);
                            void scanDevice();
                          }}
                          className="mt-1 inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-sm font-medium hover:bg-[var(--hover)] disabled:opacity-60"
                        >
                          {scanning ? <LoaderCircle aria-hidden size={16} className="animate-spin" /> : <RefreshCw aria-hidden size={16} />}
                          {scanning ? 'Scanning…' : 'Refresh library'}
                        </button>
                      )}
                      {onAddDocumentFolder && allFilesAccess !== true && (
                        <button
                          type="button"
                          role="menuitem"
                          disabled={scanning}
                          onClick={() => {
                            setMenuOpen(false);
                            void addDocumentFolder();
                          }}
                          className="mt-1 inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-sm font-medium hover:bg-[var(--hover)] disabled:opacity-60"
                        >
                          <FolderPlus aria-hidden size={16} />
                          Allow a document folder
                        </button>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* One horizontal row on purpose: wrapping pushed the list halfway
              down the screen on phones. Keep it scrollable — see AGENTS.md. */}
          <div className={clsx('overflow-hidden transition-all duration-200', chipsHidden ? 'max-h-0 opacity-0' : 'max-h-16 opacity-100')}>
            <div className="chip-scroller -mx-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <div role="group" aria-label="Filter files" className="flex w-max gap-2">
                <LocationChips
                  volumes={storageVolumes}
                  activeId={volumeFilter}
                  onChange={setVolumeFilter}
                  accentClass="border-[var(--accent-files)] bg-[var(--accent-files-soft)] text-[var(--text)]"
                />
                {FILTERS.map(({ id, label }) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={filter === id}
                    onClick={() => setFilter(id)}
                    className={clsx('min-h-10 shrink-0 rounded-full border px-3.5 text-sm transition-colors focus-visible:outline focus-visible:outline-[var(--focus-ring-width)] focus-visible:outline-[var(--focus-ring-color)]', filter === id ? 'border-[var(--accent-files)] bg-[var(--accent-files-soft)] text-[var(--text)]' : 'border-[var(--border)] text-[var(--muted)] hover:bg-[var(--hover)]')}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </header>

      {selecting && (
        <div className="flex-none border-b border-[var(--border)] bg-[var(--surface)] px-3 py-1.5">
          <div className="mx-auto flex w-full max-w-6xl items-center gap-1">
            <button
              type="button"
              aria-label="Cancel selection"
              onClick={() => {
                setSelecting(false);
                setSelectionIds(new Set());
              }}
              className="grid size-11 shrink-0 place-items-center rounded-lg text-[var(--text)]"
            >
              <X aria-hidden size={19} />
            </button>
            <div className="min-w-0 flex-1 px-1">
              <p className="truncate text-sm font-medium leading-tight">{selectedFiles.length} selected</p>
              <p className="text-xs leading-tight text-[var(--muted)]">{formatSize(selectedSize)}</p>
            </div>
            <button
              type="button"
              aria-label={selectionIds.size >= visibleFiles.length && visibleFiles.length > 0 ? 'Clear all' : 'Select all'}
              onClick={() =>
                setSelectionIds((current) =>
                  current.size >= visibleFiles.length && visibleFiles.length > 0
                    ? new Set()
                    : new Set(visibleFiles.map((item) => item.id)),
                )
              }
              className="grid size-11 shrink-0 place-items-center rounded-lg text-[var(--muted)]"
            >
              <CheckCheck aria-hidden size={18} />
            </button>
            <button
              type="button"
              aria-label="Share selected"
              disabled={selectedFiles.length === 0}
              onClick={() => {
                const [only] = selectedFiles;
                if (selectedFiles.length === 1 && only) {
                  useShareStore.getState().open(only);
                  return;
                }
                const uris = selectedFiles.flatMap((item) => (item.sourcePath ? [item.sourcePath] : []));
                if (uris.length !== selectedFiles.length) {
                  setRemovalMessage('Only files stored on this device can be shared.');
                  return;
                }
                const mimes = new Set(selectedFiles.map((item) => item.mime || 'application/octet-stream'));
                void deviceScanner
                  .shareFiles(uris, mimes.size === 1 ? [...mimes][0] : '*/*')
                  .then(() => setRemovalMessage(`Sharing ${uris.length} files.`))
                  .catch((error: unknown) =>
                    setRemovalMessage(error instanceof Error ? error.message : 'Android could not share these files.'),
                  );
              }}
              className="grid size-11 shrink-0 place-items-center rounded-lg text-[var(--muted)] disabled:opacity-40"
            >
              <FileUp aria-hidden size={18} />
            </button>
            <button
              type="button"
              aria-label="Send selected to a nearby OG"
              disabled={selectedFiles.length === 0}
              onClick={() => useNearbyStore.getState().openSend(selectedFiles)}
              className="grid size-11 shrink-0 place-items-center rounded-lg text-[var(--muted)] disabled:opacity-40"
            >
              <Wifi aria-hidden size={18} />
            </button>
            <button
              type="button"
              aria-label="Copy selected to SD card"
              disabled={selectedFiles.length === 0 || copyingToSd}
              onClick={() => void copyItemsToSd(selectedFiles)}
              className="grid size-11 shrink-0 place-items-center rounded-lg text-[var(--muted)] disabled:opacity-40"
            >
              <FolderPlus aria-hidden size={18} />
            </button>
            <button
              type="button"
              aria-label="Delete selected"
              disabled={selectedFiles.length === 0 || scanning}
              onClick={() => void deleteSelectedFiles()}
              className="grid size-11 shrink-0 place-items-center rounded-lg bg-[var(--danger)] text-white disabled:opacity-40"
            >
              <Trash2 aria-hidden size={18} />
            </button>
          </div>
        </div>
      )}
      <div className="mx-auto flex min-h-0 w-full max-w-6xl flex-1">
        <div ref={contentScrollRef} className="min-w-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6" onScroll={handleContentScroll}>
          {(scanError || removalMessage) && (
            <div aria-live="polite" className="mb-3 text-sm">
              {scanError && (
                <p role="alert" className="text-[var(--danger)]">
                  {scanError}{' '}
                  <button type="button" onClick={() => setScanError(null)} className="ml-1 whitespace-nowrap underline">Dismiss</button>
                </p>
              )}
              {!scanError && removalMessage && <p role="status" className="text-[var(--muted)]">{removalMessage}</p>}
            </div>
          )}
          {allFilesAccess === false && (
            <div role="status" className="mb-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-sm">
              <p className="font-medium">OG can only see part of your storage</p>
              <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
                Android hides documents, ebooks and app folders from apps without <strong>All files access</strong>. Turn it on once and OG indexes everything on shared storage — Downloads, Books, Documents, WhatsApp and the rest.
              </p>
              <button
                type="button"
                onClick={() => void enableAllFilesAccess()}
                disabled={scanning}
                className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-lg bg-[var(--accent-files)] px-3.5 text-sm font-semibold text-white disabled:opacity-60"
              >
                <ShieldCheck aria-hidden size={16} />
                {scanning ? 'Waiting for Android…' : 'Turn on all files access'}
              </button>
            </div>
          )}
          {folderNotice && (
            <div role="status" className="mb-4 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 text-sm">
              <div className="flex items-start gap-2">
                <FolderOpen aria-hidden size={16} className="mt-0.5 shrink-0 text-[var(--accent-files)]" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {folderNotice.count > 0
                      ? `${folderNotice.count.toLocaleString()} ${folderNotice.count === 1 ? 'file' : 'files'} indexed${folderNotice.label ? ` from ${folderNotice.label}` : ''}`
                      : `No files were found${folderNotice.label ? ` in ${folderNotice.label}` : ' in that folder'}`}
                  </p>
                  {folderNotice.count > 0 && (
                    <p className="mt-0.5 text-xs text-[var(--muted)]">PDFs and ebooks are under the Documents filter.</p>
                  )}
                  {folderNotice.warnings.length > 0 && (
                    <ul className="mt-1 list-inside list-disc text-xs text-[var(--muted)]">
                      {folderNotice.warnings.slice(0, 4).map((warning) => <li key={warning}>{warning}</li>)}
                    </ul>
                  )}
                </div>
                <button
                  type="button"
                  aria-label="Dismiss folder result"
                  onClick={() => setFolderNotice(null)}
                  className="grid size-8 shrink-0 place-items-center rounded-md text-[var(--muted)] hover:bg-[var(--hover)]"
                >
                  <X aria-hidden size={15} />
                </button>
              </div>
            </div>
          )}
          {scanWarnings.length > 0 && (
            <div role="status" className="mb-4 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 text-sm">
              <p className="font-medium">Some locations were only partially scanned.</p>
              <ul className="mt-1 list-inside list-disc text-[var(--muted)]">
                {scanWarnings.map((warning) => <li key={warning}>{warning}</li>)}
              </ul>
            </div>
          )}
          {folderFilter !== 'all' && filter !== 'folders' && (
            <div className="mb-3 flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 text-xs">
              <FolderOpen aria-hidden size={14} className="shrink-0 text-[var(--accent-files)]" />
              <span className="min-w-0 flex-1 truncate">{folderFilter}</span>
              <button type="button" onClick={() => setFolderFilter('all')} className="shrink-0 rounded-md px-2 py-1 font-medium text-[var(--accent-ink)] hover:bg-[var(--hover)]">
                Show all folders
              </button>
            </div>
          )}
          {filter === 'trash' && visibleFiles.length > 0 && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-soft)] px-3 py-2">
              <p className="min-w-0 flex-1 text-xs text-[var(--danger)]">
                {visibleFiles.length} in OG Trash. Media files need Android’s approval before they leave the device.
              </p>
              <button
                type="button"
                onClick={() => setConfirmPermanentDelete(visibleFiles)}
                disabled={scanning}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[var(--danger)] px-3 text-sm font-semibold text-white disabled:opacity-60"
              >
                <Trash2 aria-hidden size={15} /> Empty trash
              </button>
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
          ) : filter === 'folders' ? (
            <section aria-label="Device folders" className="space-y-3">
              {onAddDocumentFolder && allFilesAccess !== true && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => void addDocumentFolder()}
                    disabled={scanning}
                    className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg bg-[var(--accent-files)] px-4 text-sm font-semibold text-white disabled:opacity-60"
                  >
                    <FolderPlus aria-hidden size={17} /> Allow a folder
                  </button>
                </div>
              )}
              <FolderBrowser
                sections={folderSections}
                files={folderFiles}
                path={folderFilter === 'all' ? '' : folderFilter}
                onNavigate={(path) => setFolderFilter(path || 'all')}
                onOpenFile={(item) => {
                  setSelectedId(item.id);
                  setFilter('all');
                }}
              />
            </section>
          ) : filter === 'duplicates' ? (
            <section aria-label="Exact duplicate photos" className="space-y-4">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm text-[var(--muted)]">
                <label className="flex min-h-11 items-center gap-2 text-[var(--text)]">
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
                              {item.kind === 'image' ? (
                                <span className="h-10 w-10 shrink-0 overflow-hidden rounded-md">
                                  <MediaArtwork item={item} shape="square" />
                                </span>
                              ) : (
                                <Image aria-hidden size={18} className="shrink-0 text-[var(--accent-files)]" />
                              )}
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
                {allFilesAccess === true ? 'Refresh to scan again.' : 'Allow a folder to add documents.'}
              </p>
              {onAddDocumentFolder && allFilesAccess !== true && (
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
            <ul className={clsx(view === 'grid'
              ? 'grid grid-cols-2 gap-2 min-[520px]:grid-cols-3 md:grid-cols-5 xl:grid-cols-6'
              : 'flex flex-col gap-2')}>
              {shownFiles.map((item) => {
                const selected = selecting ? selectionIds.has(item.id) : selectedId === item.id;
                return (
                  <li
                    key={item.id}
                    className="min-w-0 [content-visibility:auto] [contain-intrinsic-size:auto_180px]"
                  >
                    <button
                      type="button"
                      aria-pressed={selected}
                      aria-label={`${item.title || 'Untitled file'}, ${KIND_LABEL[item.kind]}`}
                      onClick={() => {
                        if (longPressFired.current) {
                          longPressFired.current = false;
                          return;
                        }
                        // In selection mode a tap only toggles the item.
                        if (selecting) {
                          toggleSelection(item);
                          return;
                        }
                        // Every kind opens something: reader, photo viewer, player,
                        // text viewer, or the app that owns the format.
                        openItem(item);
                      }}
                      onPointerDown={(event) => {
                        if (event.pointerType === 'mouse') return;
                        beginLongPress(item);
                      }}
                      onPointerUp={cancelLongPress}
                      onPointerMove={cancelLongPress}
                      onPointerLeave={cancelLongPress}
                      onPointerCancel={cancelLongPress}
                      onContextMenu={(event) => {
                        event.preventDefault();
                        setActionItem(item);
                      }}
                      className={clsx(
                        'group relative w-full text-left transition-colors focus-visible:outline focus-visible:outline-[var(--focus-ring-width)] focus-visible:outline-[var(--focus-ring-color)]',
                        view === 'grid'
                          ? clsx('aspect-square overflow-hidden rounded-lg bg-[var(--surface-2)]', selected ? 'ring-2 ring-inset ring-[var(--accent-files)]' : 'ring-1 ring-inset ring-black/5')
                          : clsx('flex min-h-16 items-center gap-3 rounded-xl border px-3 py-2', selected ? 'border-[var(--accent-files)] bg-[var(--selected)]' : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--hover)]'),
                      )}
                    >
                      {view === 'grid' ? (
                        <>
                          <span className="absolute inset-0 block">
                            <MediaArtwork item={item} shape="square" />
                          </span>
                          <span className="absolute right-1 top-1 rounded bg-black/55 px-1 py-0.5 text-[10px] font-medium leading-4 text-white">
                            {formatSize(item.size)}
                          </span>
                          {item.flags.hidden && !selecting && (
                            <span className="absolute left-1 top-1 rounded bg-black/55 px-1 py-0.5 text-[10px] font-medium text-white">
                              {String(item.metadata.hiddenReason ?? 'Hidden')}
                            </span>
                          )}
                          <span className="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/75 via-black/35 to-transparent px-1.5 pb-1 pt-4 text-[10px] font-medium leading-4 text-white">
                            {item.title || 'Untitled file'}
                          </span>
                          {selecting && (
                            <span
                              aria-hidden="true"
                              className={`absolute left-1 top-1 grid size-5 place-items-center rounded-full border ${
                                selected ? 'border-[var(--accent-files)] bg-[var(--accent-files)] text-white' : 'border-white/70 bg-black/35'
                              }`}
                            >
                              {selected && <Check size={12} />}
                            </span>
                          )}
                        </>
                      ) : (
                        <>
                          <span className="block h-11 w-11 shrink-0 overflow-hidden rounded-lg">
                            <MediaArtwork item={item} shape="square" />
                          </span>
                          {selecting && (
                            <span
                              aria-hidden="true"
                              className={`absolute right-2 top-2 grid size-6 place-items-center rounded-full border ${
                                selected ? 'border-[var(--accent-files)] bg-[var(--accent-files)] text-white' : 'border-[var(--border-2)] bg-[var(--surface)]'
                              }`}
                            >
                              {selected && <Check size={14} />}
                            </span>
                          )}
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium">{item.title || 'Untitled file'}</span>
                            <span className="mt-1 flex items-center gap-2 text-xs text-[var(--muted)]">
                              <span>{KIND_LABEL[item.kind]}</span>
                              <span aria-hidden>·</span>
                              <span>{formatSize(item.size)}</span>
                              {item.flags.hidden && <span className="rounded-full bg-[var(--surface-2)] px-2 py-0.5">{String(item.metadata.hiddenReason ?? 'Hidden')}</span>}
                            </span>
                          </span>
                          <span className="hidden shrink-0 text-xs text-[var(--muted)] sm:block">{formatDate(item.modifiedAt)}</span>
                        </>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {visibleFiles.length > shownFiles.length && (
            <div ref={loadMoreRef} className="flex justify-center py-4">
              <button
                type="button"
                onClick={() => setRenderLimit((value) => value + PAGE_SIZE)}
                className="min-h-11 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 text-sm text-[var(--muted)]"
              >
                Show more ({visibleFiles.length - shownFiles.length} left)
              </button>
            </div>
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
      {actionItem && (
        <div className="fixed inset-0 z-50 bg-[var(--scrim)]" role="presentation" onClick={() => setActionItem(null)}>
          <section
            role="dialog"
            aria-modal="true"
            aria-label={`Actions for ${actionItem.title || 'file'}`}
            onClick={(event) => event.stopPropagation()}
            className="absolute inset-x-3 bottom-[calc(var(--safe-area-bottom)+12px)] mx-auto max-w-md overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2 pb-[calc(var(--safe-area-bottom)+8px)] shadow-xl"
          >
            <p className="truncate px-3 py-2 text-xs font-medium uppercase tracking-wide text-[var(--muted)]">
              {actionItem.title || 'Untitled file'}
            </p>
            <button
              type="button"
              onClick={() => {
                const target = actionItem;
                setActionItem(null);
                openItem(target);
              }}
              className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm hover:bg-[var(--hover)]"
            >
              <BookOpen aria-hidden size={17} className="text-[var(--accent-files)]" />
              Open
            </button>
            {actionItem.kind === 'image' && actionItem.sourcePath && (
              <button
                type="button"
                onClick={() => {
                  const target = actionItem;
                  setActionItem(null);
                  setWallpaperItem(target);
                }}
                className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm hover:bg-[var(--hover)]"
              >
                <Wallpaper aria-hidden size={17} className="text-[var(--muted)]" /> Set as wallpaper
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const target = actionItem;
                setActionItem(null);
                setInfoItem({ item: target });
              }}
              className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm hover:bg-[var(--hover)]"
            >
              <Info aria-hidden size={17} className="text-[var(--muted)]" /> File info
            </button>
            {actionItem.sourcePath && (
              <button
                type="button"
                onClick={() => {
                  const target = actionItem;
                  setActionItem(null);
                  useShareStore.getState().open(target);
                }}
                className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm hover:bg-[var(--hover)]"
              >
                <FileUp aria-hidden size={17} className="text-[var(--muted)]" /> Share
              </button>
            )}
            {actionItem.sourcePath && (
              <button
                type="button"
                onClick={() => {
                  const target = actionItem;
                  setActionItem(null);
                  void copyItemsToSd([target]);
                }}
                className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm hover:bg-[var(--hover)]"
              >
                <FolderPlus aria-hidden size={17} className="text-[var(--muted)]" /> Copy to SD card
              </button>
            )}
            {actionItem.sourcePath && canDeleteFromDevice(actionItem) && (
              <button
                type="button"
                onClick={() => {
                  const target = actionItem;
                  setActionItem(null);
                  setConfirmMoveToSd([target]);
                }}
                className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm hover:bg-[var(--hover)]"
              >
                <FolderPlus aria-hidden size={17} className="text-[var(--muted)]" /> Move to SD card
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const target = actionItem;
                setActionItem(null);
                setRenameItem(target);
              }}
              className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm hover:bg-[var(--hover)]"
            >
              <Pencil aria-hidden size={17} className="text-[var(--muted)]" /> Rename
            </button>
            {isZipArchive(actionItem) && (
              <button
                type="button"
                onClick={() => {
                  const target = actionItem;
                  setActionItem(null);
                  void extractZip(target);
                }}
                className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm hover:bg-[var(--hover)]"
              >
                <Archive aria-hidden size={17} className="text-[var(--muted)]" /> Extract here
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                const target = actionItem;
                setActionItem(null);
                setSelecting(true);
                setSelectionIds(new Set([target.id]));
              }}
              className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm hover:bg-[var(--hover)]"
            >
              <Check aria-hidden size={17} className="text-[var(--muted)]" /> Select multiple
            </button>
            {!isOgTrashed(actionItem) && (
              <button
                type="button"
                onClick={() => {
                  const target = actionItem;
                  setActionItem(null);
                  setConfirmTrash(target);
                }}
                className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm hover:bg-[var(--hover)]"
              >
                <Trash2 aria-hidden size={17} className="text-[var(--muted)]" /> Move to OG Trash
              </button>
            )}
            {canDeleteFromDevice(actionItem) && !isOgTrashed(actionItem) && (
              <button
                type="button"
                onClick={() => {
                  setActionItem(null);
                  setConfirmSinglePhotoDelete(actionItem);
                }}
                className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm text-[var(--danger)] hover:bg-[var(--danger-soft)]"
              >
                <Trash2 aria-hidden size={17} /> Delete {KIND_LABEL[actionItem.kind].toLowerCase()} from device
              </button>
            )}
          </section>
        </div>
      )}
      {renameItem && (
        <RenameDialog
          title="Rename file"
          initialValue={renameItem.title}
          hint="Changes the name inside OG. The original file on your device is not renamed."
          onCancel={() => setRenameItem(null)}
          onSave={async (name) => {
            const next = {
              ...renameItem,
              title: name,
              metadata: { ...renameItem.metadata, originalName: renameItem.metadata.originalName ?? renameItem.title },
            };
            await useLibraryStore.getState().upsertItem(next);
            setSelectedId((current) => (current === next.id ? next.id : current));
            setRenameItem(null);
            setRemovalMessage('Renamed.');
          }}
        />
      )}
      {textItem && <TextViewer item={textItem} onClose={() => setTextItem(null)} />}
      {epubItem && (
        <EpubReader
          item={epubItem}
          initialChapter={Number(epubItem.metadata.readerPage) || 1}
          onClose={(chapter) => {
            const current = epubItem;
            setEpubItem(null);
            if (!current) return;
            void useLibraryStore
              .getState()
              .upsertItem({ ...current, metadata: { ...current.metadata, readerPage: chapter } });
          }}
        />
      )}
      {infoItem && (
        <FileInfoSheet
          item={infoItem.item}
          message={infoItem.message}
          onClose={() => setInfoItem(null)}
        />
      )}
      {wallpaperItem && (
        <WallpaperSheet
          photo={wallpaperItem}
          photos={viewerPhotos}
          onClose={() => setWallpaperItem(null)}
        />
      )}
      {viewerId && (
        <PhotoViewer
          photos={viewerPhotos}
          initialId={viewerId}
          onClose={() => setViewerId(null)}
          onDelete={deleteDeviceFile}
          onMoveToTrash={(target) => {
            updateSelected(moveToOgTrash(target));
            setViewerId(null);
            setRemovalMessage('Moved to OG Trash. Find it under Filters → OG Trash.');
          }}
          onSaveEdit={saveEditedCopy}
        />
      )}
      {readerDocument && (
        <Suspense fallback={<div className="fixed inset-0 z-50 bg-[var(--bg)]" />}>
          <DocumentReader
            item={readerDocument.item}
            bytes={readerDocument.bytes}
            initialPage={Number(readerDocument.item.metadata.readerPage) || 1}
            initialMarks={marksFrom(readerDocument.item)}
            initialCitations={citationsFrom(readerDocument.item)}
            initialBookmarks={bookmarksFrom(readerDocument.item)}
            initialHighlights={highlightsFrom(readerDocument.item)}
            onProgress={(page, marks, citations, bookmarks, highlights) => {
              void persistReading(readerDocument.item, page, marks, citations, bookmarks, highlights);
            }}
            onClose={(page, marks, citations, bookmarks, highlights) => {
              setReaderDocument(null);
              void persistReading(readerDocument.item, page, marks, citations, bookmarks, highlights);
            }}
          />
        </Suspense>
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
      {confirmMoveToSd && (
        <div className="fixed inset-0 z-[60] bg-[var(--scrim)]" role="presentation" onClick={() => setConfirmMoveToSd(null)}>
          <section role="dialog" aria-modal="true" aria-labelledby="move-sd-title" className="absolute inset-x-4 bottom-[calc(var(--safe-area-bottom)+16px)] mx-auto max-w-lg rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xl" onClick={(event) => event.stopPropagation()}>
            <h2 id="move-sd-title" className="text-lg font-semibold">Move {confirmMoveToSd.length === 1 ? 'this file' : `${confirmMoveToSd.length} files`} to SD?</h2>
            <p className="mt-2 text-sm text-[var(--muted)]">
              You will choose a folder on the card. OG copies the files there, then deletes the originals only when every copy is confirmed.
            </p>
            <p className="mt-2 text-sm font-medium text-[var(--danger)]">Check the copies before relying on them.</p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmMoveToSd(null)} className="min-h-11 rounded-lg border border-[var(--border)] px-4 text-sm">Cancel</button>
              <button type="button" disabled={copyingToSd} onClick={() => void copyItemsToSd(confirmMoveToSd, true)} className="min-h-11 rounded-lg bg-[var(--accent-files)] px-4 text-sm font-semibold text-white disabled:opacity-50">
                {copyingToSd ? 'Moving…' : 'Copy, then delete originals'}
              </button>
            </div>
          </section>
        </div>
      )}
      {confirmSinglePhotoDelete && (
        <div className="fixed inset-0 z-[60] bg-[var(--scrim)]" role="presentation" onClick={() => setConfirmSinglePhotoDelete(null)}>
          <section role="dialog" aria-modal="true" aria-labelledby="delete-photo-title" className="absolute inset-x-4 bottom-[calc(var(--safe-area-bottom)+16px)] mx-auto max-w-lg rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xl" onClick={(event) => event.stopPropagation()}>
            <h2 id="delete-photo-title" className="text-lg font-semibold">Delete this file?</h2>
            <p className="mt-2 text-sm text-[var(--muted)]">
              {isMediaStorePath(confirmSinglePhotoDelete)
                ? 'Delete this file from the device? Android will ask you to confirm.'
                : 'This removes the file from the device. It does not go to OG Trash.'}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmSinglePhotoDelete(null)} className="min-h-11 rounded-lg border border-[var(--border)] px-4 text-sm">Cancel</button>
              <button type="button" disabled={scanning} onClick={() => void removeSinglePhoto(confirmSinglePhotoDelete)} className="min-h-11 rounded-lg bg-[var(--danger)] px-4 text-sm font-semibold text-white disabled:opacity-50">
                Delete from device
              </button>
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
            className="absolute inset-x-4 bottom-[calc(var(--safe-area-bottom)+16px)] mx-auto max-w-lg rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="remove-duplicates-title" className="text-lg font-semibold">Review selected photos</h2>
            <p className="mt-2 text-sm text-[var(--muted)]">
              Delete {selectedRemovalItems.length} selected photo{selectedRemovalItems.length === 1 ? '' : 's'} from the device?
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmRemoval(false)} className="min-h-11 rounded-lg border border-[var(--border)] px-4 text-sm">Cancel</button>
              <button
                type="button"
                disabled={scanning || !canRemoveSelected}
                onClick={() => void removeSelectedDuplicates()}
                className="min-h-11 rounded-lg bg-[var(--accent-files)] px-4 text-sm font-semibold text-white disabled:opacity-50"
              >
                Delete photos
              </button>
            </div>
          </section>
        </div>
      )}
      {confirmTrash && (
        <div className="fixed inset-0 z-[60] bg-[var(--scrim)]" role="presentation" onClick={() => setConfirmTrash(null)}>
          <section role="dialog" aria-modal="true" aria-labelledby="trash-file-title" className="absolute inset-x-4 bottom-[calc(var(--safe-area-bottom)+16px)] mx-auto max-w-lg rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xl" onClick={(event) => event.stopPropagation()}>
            <h2 id="trash-file-title" className="text-lg font-semibold">Move to OG Trash?</h2>
            <p className="mt-2 text-sm text-[var(--muted)]">
              {confirmTrash.title || 'This file'} moves out of your library. It is still on your device and can be restored from OG Trash at any time.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmTrash(null)} className="min-h-11 rounded-lg border border-[var(--border)] px-4 text-sm">Cancel</button>
              <button
                type="button"
                onClick={() => {
                  updateSelected(moveToOgTrash(confirmTrash));
                  setConfirmTrash(null);
                  setSelectedId(null);
                }}
                className="min-h-11 rounded-lg bg-[var(--danger)] px-4 text-sm font-semibold text-white"
              >
                Move to trash
              </button>
            </div>
          </section>
        </div>
      )}
      {confirmPermanentDelete && (
        <div className="fixed inset-0 z-[60] bg-[var(--scrim)]" role="presentation" onClick={() => setConfirmPermanentDelete(null)}>
          <section role="dialog" aria-modal="true" aria-labelledby="delete-permanently-title" className="absolute inset-x-4 bottom-[calc(var(--safe-area-bottom)+16px)] mx-auto max-w-lg rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xl" onClick={(event) => event.stopPropagation()}>
            <h2 id="delete-permanently-title" className="text-lg font-semibold">Delete {confirmPermanentDelete.length === 1 ? 'this file' : `${confirmPermanentDelete.length} files`} permanently?</h2>
            <p className="mt-2 text-sm text-[var(--muted)]">
              {(() => {
                const media = confirmPermanentDelete.filter((item) => item.sourcePath?.startsWith('content://media/')).length;
                if (media === 0) return 'These files stay on your device. They are only removed from the OG library.';
                const rest = confirmPermanentDelete.length - media;
                return `${media} media ${media === 1 ? 'file' : 'files'} ${media === 1 ? 'is' : 'are'} deleted from the device.${rest > 0 ? ` ${rest} other ${rest === 1 ? 'file is' : 'files are'} removed from the OG library only.` : ''}`;
              })()}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmPermanentDelete(null)} className="min-h-11 rounded-lg border border-[var(--border)] px-4 text-sm">Cancel</button>
              <button
                type="button"
                disabled={scanning}
                onClick={() => void permanentlyDelete(confirmPermanentDelete)}
                className="min-h-11 rounded-lg bg-[var(--danger)] px-4 text-sm font-semibold text-white disabled:opacity-50"
              >
                Delete permanently
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
