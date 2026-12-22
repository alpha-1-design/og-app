import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpDown, Bookmark, Check, CheckCheck, Clapperboard, Info, Play, Search, Trash2, X } from 'lucide-react';
import { clsx } from 'clsx';
import { EmptyState } from '../../components/ui/EmptyState';
import { ScrollRail } from '../../components/ScrollRail';
import { useStore, type StoreApi } from 'zustand';
import type { OgItem } from '../../types/OgItem';
import { MediaArtwork } from '../media/MediaArtwork';
import { MediaItemDetail } from '../media/MediaItemDetail';
import { groupEpisodes, setWatched, statsLine } from '../../services/movies';
import { onScanProgress } from '../../services/deviceLibrary';
import { matchesSearch } from '../../services/search/fields';
import { formatMediaTime, mediaDuration, mediaYear, metadataList } from '../media/metadata';
import { MediaOrganizationBar } from '../media/MediaOrganizationBar';
import { useMediaOrganizations } from '../media/useMediaOrganizations';
import { useMediaOrganizationStore, type MediaOrganizationState } from '../../store/useMediaOrganizationStore';
import { useLibraryStore } from '../../store/useLibraryStore';
import { LocationChips } from '../../components/filters/LocationChips';
import { volumeIdOf, volumesForItems } from '../../services/storageVolumes';
import { useStorageVolumesStore } from '../../store/useStorageVolumesStore';
import { deviceScanner } from '../../platform/capacitor/deviceScanner';
import { getPlatform } from '../../platform/runtime';
import { VideoTrimSheet } from './VideoTrimSheet';
import { SeriesSheet } from '../../components/movies/SeriesSheet';
import { buildSeries, type MovieSeries } from '../../services/movieSeries';
import { MediaActionsSheet } from '../media/MediaActionsSheet';
import { RenameDialog } from '../../components/ui/RenameDialog';
import { useBackClose } from '../../services/backNavigation';

type MovieSort = 'recent' | 'title' | 'year' | 'duration';
type ViewingFilter = 'all' | 'progress' | 'unwatched' | 'watched' | 'watchlist';

export interface MoviesModuleProps {
  items: OgItem[];
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
  onSelect?: (item: OgItem) => void;
  initialItemId?: string | null;
  onItemOpened?: () => void;
  onPlay?: (item: OgItem, queue?: OgItem[]) => void;
  onScanDevice?: () => Promise<number>;
  organizationStore?: StoreApi<MediaOrganizationState>;
  onUpdateItem?: (item: OgItem) => Promise<void>;
}

function visibleMovies(items: OgItem[]): OgItem[] {
  return items.filter((item) => item.kind === 'video' && !item.flags.hidden && !item.flags.vault && !item.collections.includes('OG Trash'));
}

function isWatched(item: OgItem): boolean {
  if (item.metadata.watched === true) return true;
  const duration = mediaDuration(item);
  return Boolean(duration && item.progress && item.progress.pos / duration >= 0.9);
}

function isInProgress(item: OgItem): boolean {
  return Boolean(item.progress && item.progress.pos > 0 && !isWatched(item));
}

function compareMovies(a: OgItem, b: OgItem, sort: MovieSort): number {
  if (sort === 'recent') return b.createdAt - a.createdAt || a.title.localeCompare(b.title);
  if (sort === 'duration') return (mediaDuration(b) ?? 0) - (mediaDuration(a) ?? 0) || a.title.localeCompare(b.title);
  if (sort === 'year') return (Number(mediaYear(b)) || 0) - (Number(mediaYear(a)) || 0) || a.title.localeCompare(b.title);
  return a.title.localeCompare(b.title);
}

interface MovieGridProps {
  items: OgItem[];
  onSelect: (item: OgItem) => void;
  onPlay?: (item: OgItem, queue: OgItem[]) => void;
  onToggleWatchlist?: (item: OgItem) => void;
  onLongPress?: (item: OgItem) => void;
  selectionMode?: boolean;
  selectedIds?: Set<string>;
  onToggleSelect?: (item: OgItem) => void;
}

function MovieGrid({ items, onSelect, onPlay, onToggleWatchlist, onLongPress, selectionMode = false, selectedIds, onToggleSelect }: MovieGridProps) {
  const timer = useRef<number | null>(null);
  const fired = useRef(false);
  const cancel = () => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  };
  const begin = (item: OgItem) => {
    if (!onLongPress) return;
    fired.current = false;
    cancel();
    timer.current = window.setTimeout(() => {
      timer.current = null;
      fired.current = true;
      onLongPress(item);
    }, 450);
  };
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4 lg:grid-cols-6">
      {items.map((item) => {
        const duration = mediaDuration(item);
        const watched = isWatched(item);
        const progress = item.progress && !watched ? item.progress.pos : undefined;
        const progressPercent = duration && progress !== undefined ? Math.min(100, (progress / duration) * 100) : 0;
        const genres = metadataList(item, 'genres', 'genre');
        return (
          <li key={item.id} className="min-w-0">
            <div className="relative">
            <button
              type="button"
              onClick={() => {
                if (fired.current) {
                  fired.current = false;
                  return;
                }
                if (selectionMode) {
                  onToggleSelect?.(item);
                  return;
                }
                // Tapping a film plays it, like a song; details have their own button.
                if (onPlay) onPlay(item, items);
                else onSelect(item);
              }}
              onPointerDown={(event) => {
                if (event.pointerType === 'mouse') return;
                begin(item);
              }}
              onPointerUp={cancel}
              onPointerMove={cancel}
              onPointerLeave={cancel}
              onPointerCancel={cancel}
              onContextMenu={(event) => {
                if (!onLongPress) return;
                event.preventDefault();
                onLongPress(item);
              }}
              aria-label={onPlay ? `${progress !== undefined ? 'Resume' : 'Play'} ${item.title}` : `View details for ${item.title}`}
              className="group relative block w-full overflow-hidden rounded-lg text-left [&_img]:transition-transform [&_img]:duration-500 [&_img]:ease-out hover:[&_img]:scale-[1.04] focus-visible:outline focus-visible:outline-[var(--focus-ring-width)] focus-visible:outline-[var(--accent-movies)]"
            >
              <MediaArtwork item={item} shape="poster" />
              {progress !== undefined && progress > 0 && duration !== undefined && duration > 0 && (
                <span
                  role="progressbar"
                  aria-label={`Playback progress for ${item.title}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(progressPercent)}
                  className="absolute inset-x-0 bottom-0 h-1 bg-black/50"
                >
                  <span className="block h-full bg-[var(--accent-movies)] transition-[width] duration-300 ease-out" style={{ width: `${progressPercent}%` }} />
                </span>
              )}
              {selectionMode && (
                <span
                  aria-hidden="true"
                  className={`absolute right-2 top-2 grid size-8 place-items-center rounded-full border-2 ${
                    selectedIds?.has(item.id)
                      ? 'border-[var(--accent-movies)] bg-[var(--accent-movies)] text-[var(--bg)]'
                      : 'border-white/70 bg-black/45 text-transparent'
                  }`}
                >
                  <CheckCheck size={16} />
                </span>
              )}
              {watched && !selectionMode && (
                <span className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-[var(--scrim)]" aria-label="Watched">
                  <Check aria-hidden="true" size={16} className="text-[var(--accent-movies)]" />
                </span>
              )}
              {progress !== undefined && progress > 0 && (
                <span className="absolute bottom-2 left-2 rounded-md bg-[var(--scrim)] px-2 py-1 text-xs font-medium text-white">
                  Resume {formatMediaTime(progress)}
                </span>
              )}
            </button>
            {onToggleWatchlist && (
              <button
                type="button"
                aria-label={item.metadata.favorite === true ? `Remove ${item.title} from watchlist` : `Add ${item.title} to watchlist`}
                aria-pressed={item.metadata.favorite === true}
                onClick={() => onToggleWatchlist(item)}
                className={`absolute left-2 top-2 grid size-11 place-items-center rounded-full backdrop-blur transition-colors ${
                  item.metadata.favorite === true
                    ? 'bg-white text-black'
                    : 'bg-black/45 text-white/90 hover:bg-black/65'
                }`}
              >
                <Bookmark aria-hidden="true" size={15} fill={item.metadata.favorite === true ? 'currentColor' : 'none'} />
              </button>
            )}
            </div>
            <div className="mt-2 flex items-start justify-between gap-1">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{item.title}</p>
                <p className="truncate text-xs text-[var(--muted)]">
                  {[mediaYear(item), duration === undefined ? undefined : formatMediaTime(duration), genres[0]].filter(Boolean).join(' · ') || 'Video'}
                  {statsLine(item) && <span className="block truncate font-mono text-[11px] text-[var(--muted)]">{statsLine(item)}</span>}
                </p>
              </div>
              {onPlay && (
                <button
                  type="button"
                  onClick={() => onSelect(item)}
                  aria-label={`Details for ${item.title}`}
                  className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--text)]"
                >
                  <Info aria-hidden="true" size={16} />
                </button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function MoviesModule({
  items,
  loading = false,
  error,
  onRetry,
  onSelect,
  initialItemId,
  onItemOpened,
  onPlay,
  onScanDevice,
  organizationStore = useMediaOrganizationStore,
  onUpdateItem,
}: MoviesModuleProps) {
  const [query, setQuery] = useState('');
  const [genre, setGenre] = useState('');
  const [viewing, setViewing] = useState<ViewingFilter>('all');
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const scrollRef = useRef<HTMLElement | null>(null);
  const [showSeries, setShowSeries] = useState(false);
  const [organizationId, setOrganizationId] = useState('');
  const [volumeFilter, setVolumeFilter] = useState('all');
  const [sort, setSort] = useState<MovieSort>('recent');
  const [selected, setSelected] = useState<OgItem | null>(null);
  const [seriesOpen, setSeriesOpen] = useState<MovieSeries | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState<number | null>(null);
  const [scanCount, setScanCount] = useState<number | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [itemSaveError, setItemSaveError] = useState<string | null>(null);
  const [trimItem, setTrimItem] = useState<OgItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<OgItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [actionItem, setActionItem] = useState<OgItem | null>(null);
  const [renameItem, setRenameItem] = useState<OgItem | null>(null);
  const cancelDelete = () => {
    const target = deleteTarget;
    setDeleteTarget(null);
    if (target) setSelected(target);
  };
  useBackClose(cancelDelete, deleteTarget !== null);
  const { organizations, create: createOrganization, remove: removeOrganization } = useMediaOrganizations(organizationStore);
  const organizationError = useStore(organizationStore, (state) => state.error);
  const nativeVolumes = useStorageVolumesStore((state) => state.volumes);
  const movies = useMemo(
    () => visibleMovies(items).filter((item) => volumeFilter === 'all' || volumeIdOf(item) === volumeFilter),
    [items, volumeFilter],
  );
  const storageVolumes = useMemo(() => volumesForItems(movies, nativeVolumes), [movies, nativeVolumes]);
  const genres = useMemo(
    () => [...new Set(movies.flatMap((item) => metadataList(item, 'genres', 'genre')))].sort((a, b) => a.localeCompare(b)),
    [movies],
  );
  const filtered = useMemo(() => {
    return movies.filter((item) => {
      const itemGenres = metadataList(item, 'genres', 'genre');
      const matchesQuery = matchesSearch(item, query);
      const matchesViewing = viewing === 'all'
        || (viewing === 'progress' && isInProgress(item))
        || (viewing === 'watched' && isWatched(item))
        || (viewing === 'unwatched' && !isWatched(item))
        || (viewing === 'watchlist' && item.metadata.favorite === true);
      return matchesQuery && matchesViewing && (!genre || itemGenres.includes(genre))
        && (!organizationId || item.organizationIds?.includes(organizationId));
    }).sort((a, b) => compareMovies(a, b, sort));
  }, [genre, movies, organizationId, query, sort, viewing]);
  const continuing = filtered.filter(isInProgress);
  const episodeGroups = useMemo(() => groupEpisodes(movies), [movies]);
  const seriesGroups = useMemo(() => buildSeries(filtered), [filtered]);
  const selectItem = (item: OgItem) => {
    onSelect?.(item);
    setSelected(item);
  };

  // Videos arrive from MediaStore, from SAF folders and from the filesystem
  // walk. Requiring a content://media/ path left everything else with no Delete
  // action at all, which read as "movies can't be deleted" — match Files:
  // gallery rows get Android's own confirmation, other storage is deleted
  // after OG asks.
  const isDeletablePath = (uri: string | undefined) =>
    Boolean(uri && (uri.startsWith('content://') || uri.startsWith('file://')));
  const isMediaStoreVideo = (uri: string) => uri.startsWith('content://media/');

  const canDeleteFromDevice = (item: OgItem) =>
    getPlatform().kind === 'capacitor' && isDeletablePath(item.sourcePath);

  const deleteVideo = async (target: OgItem) => {
    const uri = target.sourcePath;
    if (!uri || !isDeletablePath(uri)) {
      setActionNotice('This video cannot be deleted from OG. Its storage location is read-only.');
      setDeleteTarget(null);
      return;
    }
    setDeleting(true);
    try {
      if (isMediaStoreVideo(uri)) {
        const result = await deviceScanner.requestMediaDelete({ uris: [uri] });
        if (!result.deleted) {
          setActionNotice('Deletion canceled.');
          return;
        }
      } else {
        const deleted = await deviceScanner.deleteFile(uri);
        if (!deleted) {
          setActionNotice('The video could not be deleted. It may be read-only, or OG needs All files access.');
          return;
        }
      }
      await useLibraryStore.getState().removeItem(target.id);
      setSelected((current) => (current?.id === target.id ? null : current));
      setActionNotice('Video deleted.');
    } catch (cause) {
      setActionNotice(cause instanceof Error ? cause.message : 'The video could not be deleted.');
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };
  useEffect(() => {
    if (!initialItemId) return;
    const item = movies.find((candidate) => candidate.id === initialItemId);
    if (!item) return;
    onSelect?.(item);
    setSelected(item);
    onItemOpened?.();
  }, [initialItemId, movies, onItemOpened, onSelect]);
  const clearFilters = () => {
    setQuery('');
    setGenre('');
    setViewing('all');
    setOrganizationId('');
    setVolumeFilter('all');
  };
  const updateItem = onUpdateItem ?? ((item: OgItem) => useLibraryStore.getState().upsertItem(item));
  const toggleWatchlist = (item: OgItem) => {
    setItemSaveError(null);
    void updateItem({ ...item, metadata: { ...item.metadata, favorite: !(item.metadata.favorite === true) } }).catch(
      (error: unknown) =>
        setItemSaveError(error instanceof Error ? error.message : 'The watchlist could not be saved.'),
    );
  };
  const toggleSelected = (item: OgItem) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(item.id)) next.delete(item.id);
      else next.add(item.id);
      return next;
    });
  };
  const exitSelection = () => {
    setSelectionMode(false);
    setSelectedIds(new Set());
  };
  const selectedMovies = movies.filter((item) => selectedIds.has(item.id));
  const runBatch = async (next: OgItem[], note: string) => {
    try {
      await Promise.all(next.map((item) => updateItem(item)));
      setActionNotice(note);
    } catch {
      setActionNotice('Some videos could not be updated.');
    } finally {
      exitSelection();
    }
  };

  const assignOrganization = async (item: OgItem, id: string, assigned: boolean) => {
    const organizationIds = new Set(item.organizationIds ?? []);
    if (assigned) organizationIds.add(id);
    else organizationIds.delete(id);
    const updated = { ...item, organizationIds: [...organizationIds] };
    setSelected(updated);
    setItemSaveError(null);
    try {
      await updateItem(updated);
    } catch (error) {
      setSelected(item);
      setItemSaveError(error instanceof Error ? error.message : String(error));
    }
  };
  const deleteOrganization = async (id: string) => {
    try {
      await Promise.all(items.filter((item) => item.organizationIds?.includes(id)).map((item) =>
        updateItem({ ...item, organizationIds: item.organizationIds?.filter((organizationId) => organizationId !== id) }),
      ));
      await removeOrganization(id);
    } catch (cause) {
      setScanError(cause instanceof Error ? cause.message : String(cause));
    }
  };
  const featuredMovie = continuing[0] ?? filtered[0];
  const scanDevice = async () => {
    if (!onScanDevice) return;
    setScanning(true);
    setScanError(null);
    setScanProgress(null);
    const stopProgress = onScanProgress(({ count }) => setScanProgress(count));
    try {
      setScanCount(await onScanDevice());
    } catch (error) {
      setScanError(error instanceof Error ? error.message : String(error));
    } finally {
      stopProgress();
      setScanning(false);
      setScanProgress(null);
    }
  };

  return (
    <section ref={scrollRef} aria-labelledby="movies-title" aria-busy={loading || scanning} className="og-immersive-scroll flex h-full min-h-0 flex-col overflow-y-auto bg-[var(--bg)] text-[var(--text)]">
      <ScrollRail targetRef={scrollRef} label="Movies" refreshKey={`${filtered.length}:${viewing}:${showSeries}`} />
      <header className={clsx('flex-none border-b border-[var(--border)] px-4 pb-4 pt-5 sm:px-6', movies.length === 0 && !loading && 'hidden')}>
        <div className="mx-auto w-full max-w-6xl">
          <div className="mb-3 flex items-center gap-3">
            {featuredMovie ? (
              <button
                type="button"
                onClick={() => selectItem(featuredMovie)}
                aria-label={`View featured video ${featuredMovie.title}`}
                className="relative h-14 w-10 shrink-0 overflow-hidden rounded-xl shadow-sm"
              >
                <MediaArtwork item={featuredMovie} shape="poster" />
              </button>
            ) : (
              <span className="grid size-14 shrink-0 place-items-center rounded-xl bg-[var(--accent-movies-soft)] text-[var(--accent-movies)]">
                <Clapperboard size={22} aria-hidden="true" />
              </span>
            )}
            <div className="min-w-0 flex-1">
              <h1 id="movies-title" className="sr-only">Movies</h1>
              <p className="truncate text-sm font-medium">
                {movies.length} {movies.length === 1 ? 'video' : 'videos'}
              </p>
              <p className="truncate text-xs text-[var(--muted)]">
                {continuing.length > 0 ? `${continuing.length} in progress` : 'On this device'}
              </p>
            </div>
          </div>
          <div className="mb-3 flex items-center gap-2">
            <label className="flex min-h-12 min-w-0 flex-1 items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3">
              <Search aria-hidden="true" size={17} className="shrink-0 text-[var(--muted)]" />
              <span className="sr-only">Search movies</span>
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search movies, genres"
                className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[var(--muted-2)]"
              />
            </label>
            <label className="flex min-h-12 shrink-0 items-center rounded-lg border border-[var(--border)] bg-[var(--surface)] pl-2.5 pr-1 text-sm">
              <ArrowUpDown aria-hidden="true" size={15} className="mr-1 shrink-0 text-[var(--muted)]" />
              <select aria-label="Sort movies" value={sort} onChange={(event) => setSort(event.target.value as MovieSort)} className="h-11 max-w-32 bg-transparent text-[var(--text)]">
                <option value="recent">Recently added</option>
                <option value="title">Title</option>
                <option value="year">Year</option>
                <option value="duration">Runtime</option>
              </select>
            </label>
          </div>
          <div className="chip-scroller -mx-1 mb-3 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <div role="group" aria-label="Filter movies" className="flex w-max gap-2">
              <LocationChips
                volumes={storageVolumes}
                activeId={volumeFilter}
                onChange={setVolumeFilter}
                accentClass="border-[var(--accent-movies)] bg-[var(--accent-movies-soft)] text-[var(--text)]"
              />
              {([
                ['all', 'All'],
                ['progress', 'In progress'],
                ['unwatched', 'Unwatched'],
                ['watched', 'Watched'],
                ['watchlist', 'Watchlist'],
              ] as const).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={viewing === value}
                  onClick={() => setViewing(value)}
                  className={`min-h-11 shrink-0 rounded-full border px-3 text-sm ${viewing === value ? 'border-[var(--accent-movies)] bg-[var(--accent-movies-soft)] text-[var(--text)]' : 'border-[var(--border)] text-[var(--muted)] hover:bg-[var(--hover)]'}`}
                >
                  {label}
                </button>
              ))}
              {episodeGroups.length > 0 && (
                <button
                  type="button"
                  aria-pressed={showSeries}
                  onClick={() => setShowSeries((open) => !open)}
                  className={`min-h-11 shrink-0 rounded-full border px-3 text-sm ${showSeries ? 'border-[var(--accent-movies)] bg-[var(--accent-movies-soft)] text-[var(--text)]' : 'border-[var(--border)] text-[var(--muted)] hover:bg-[var(--hover)]'}`}
                >
                  Series ({episodeGroups.length})
                </button>
              )}
              <span aria-hidden="true" className="mx-1 h-6 w-px shrink-0 bg-[var(--border)]" />
              {genres.length > 0 && [['', 'All genres'], ...genres.map((value) => [value, value])].map(([value, label]) => (
                <button
                  key={value || 'all'}
                  type="button"
                  aria-pressed={genre === value}
                  onClick={() => setGenre(value)}
                  className={`min-h-11 shrink-0 rounded-full border px-3 text-sm ${genre === value ? 'border-[var(--accent-movies)] bg-[var(--accent-movies-soft)] text-[var(--text)]' : 'border-[var(--border)] text-[var(--muted)] hover:bg-[var(--hover)]'}`}
                >
                  {label}
                </button>
              ))}
              <span aria-hidden="true" className="mx-1 h-6 w-px shrink-0 bg-[var(--border)]" />
              <MediaOrganizationBar
                embedded
                organizations={organizations}
                activeId={organizationId}
                onSelect={setOrganizationId}
                onCreate={createOrganization}
                onRemove={deleteOrganization}
                activeChipClass="border-[var(--accent-movies)] bg-[var(--accent-movies-soft)] text-[var(--text)]"
              />
              <button
                type="button"
                aria-pressed={selectionMode}
                onClick={() => (selectionMode ? exitSelection() : setSelectionMode(true))}
                className={`min-h-11 shrink-0 rounded-full border px-3 text-sm ${selectionMode ? 'border-[var(--accent-movies)] bg-[var(--accent-movies-soft)] text-[var(--text)]' : 'border-[var(--border)] text-[var(--muted)] hover:bg-[var(--hover)]'}`}
              >
                {selectionMode ? 'Selecting' : 'Select'}
              </button>
            </div>
          </div>
          {organizationError && <p role="status" className="mt-2 text-xs text-[var(--danger)]">{organizationError}</p>}
        </div>
      </header>

      <div className={clsx('mx-auto w-full max-w-6xl flex-1 px-4 pb-[calc(var(--space-16)+var(--space-10)+var(--safe-area-bottom))] sm:px-6', movies.length === 0 ? 'pt-4' : 'py-5')}>
        {loading ? (
          <div role="status" aria-label="Loading movies" className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            <span className="sr-only">Loading movies…</span>
            {Array.from({ length: 8 }, (_, index) => <div key={index} aria-hidden="true" className="aspect-[2/3] animate-pulse rounded-lg bg-[var(--surface-2)]" />)}
          </div>
        ) : error ? (
          <div role="alert" className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-5 py-10 text-center">
            <Clapperboard aria-hidden="true" size={28} className="mx-auto mb-3 text-[var(--accent-movies)]" />
            <h2 className="font-semibold">Movies couldn’t be loaded</h2>
            <p className="mt-2 text-sm text-[var(--muted)]">{error}</p>
            {onRetry && <button type="button" onClick={onRetry} className="mt-4 min-h-12 rounded-lg og-glass-btn px-5 text-sm font-semibold text-[var(--bg)]">Try again</button>}
          </div>
        ) : movies.length === 0 ? (
          <div className="mx-auto flex min-h-[56dvh] w-full max-w-md items-center">
            <div className="w-full rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
            <EmptyState
              icon={Clapperboard}
              art="movies"
              tone={{ icon: 'var(--accent-movies)', soft: 'var(--accent-movies-soft)' }}
              hint={['MP4', 'MKV', 'WEBM', 'AVI']}
              title="Your video shelf is empty"
              description={
                onScanDevice ? 'Scan this device to find the films and clips already on it.' : 'Device scanning is available in the Android app.'
              }
              action={
                onScanDevice
                  ? { label: scanning ? 'Scanning…' : 'Scan device', onClick: () => void scanDevice(), disabled: scanning }
                  : undefined
              }
              footer={
                <>
                  {scanning && (
                    <p role="status">
                      Scanning device files…
                      {scanProgress !== null && ` ${scanProgress.toLocaleString()} found so far`}
                    </p>
                  )}
                  {!scanning && scanError && <p role="alert" className="text-[var(--danger)]">{scanError}</p>}
                  {!scanning && !scanError && scanCount !== null && <p>Found {scanCount} device files.</p>}
                </>
              }
            />
            </div>
          </div>
        ) : filtered.length === 0 ? (
          <div role="status" className="flex min-h-48 flex-col items-center justify-center text-center">
            <h2 className="font-semibold">No movies match those filters</h2>
            <p className="mt-2 text-sm text-[var(--muted)]">
              {viewing === 'watchlist'
                ? 'Tap the bookmark on any poster to keep it here for later.'
                : 'Try a different search or reset your filters.'}
            </p>
            <button type="button" onClick={clearFilters} className="mt-4 min-h-12 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 text-sm font-medium hover:bg-[var(--hover)]">Clear search and filters</button>
          </div>
        ) : (
          <div className="og-stagger space-y-7">
            {featuredMovie && (
              <section aria-label="Featured video" className="relative isolate flex min-h-40 items-end overflow-hidden rounded-2xl bg-black p-4 sm:min-h-52 sm:p-6">
                <div aria-hidden="true" className="absolute inset-0 -z-10">
                  <MediaArtwork item={featuredMovie} shape="poster" />
                </div>
                <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black/92 via-black/55 to-black/10" />
                <div className="max-w-xl">
                  <p className="og-section-label text-sm text-white/70">{isInProgress(featuredMovie) ? 'Continue watching' : 'In your library'}</p>
                  <h2 className="mt-1 text-xl font-semibold text-white">{featuredMovie.title}</h2>
                  <p className="mt-1 text-sm text-white/70">{[mediaYear(featuredMovie), mediaDuration(featuredMovie) === undefined ? undefined : formatMediaTime(mediaDuration(featuredMovie)!), ...metadataList(featuredMovie, 'genres', 'genre').slice(0, 1)].filter(Boolean).join(' · ') || 'Video file'}</p>
                  <div className="mt-3 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => (onPlay ? onPlay(featuredMovie, filtered) : selectItem(featuredMovie))}
                      className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-white px-4 text-sm font-semibold text-black transition-transform active:scale-[0.98] hover:bg-white/90"
                    >
                      <Play aria-hidden="true" size={14} fill="currentColor" />
                      {isInProgress(featuredMovie) ? 'Resume' : 'Play'}
                    </button>
                    <button
                      type="button"
                      onClick={() => selectItem(featuredMovie)}
                      className="min-h-11 rounded-lg border border-white/30 px-3 text-sm font-medium text-white/90 hover:bg-white/10"
                    >
                      Details
                    </button>
                  </div>
                </div>
                {(() => {
                  const duration = mediaDuration(featuredMovie);
                  const pos = featuredMovie.progress?.pos ?? 0;
                  const percent = duration ? Math.min(100, (pos / duration) * 100) : 0;
                  if (!duration || percent <= 0) return null;
                  return (
                    <div className="absolute inset-x-0 bottom-0 h-1 bg-white/20" aria-hidden="true">
                      <div className="h-full bg-[var(--accent-movies)]" style={{ width: `${percent}%` }} />
                    </div>
                  );
                })()}
              </section>
            )}
            {continuing.length > 0 && (
              <section aria-labelledby="movies-continue-heading">
                <h2 id="movies-continue-heading" className="mb-3 text-lg font-semibold">Continue watching</h2>
                <MovieGrid items={continuing} onSelect={selectItem} onPlay={onPlay} onToggleWatchlist={toggleWatchlist} onLongPress={setActionItem} selectionMode={selectionMode} selectedIds={selectedIds} onToggleSelect={toggleSelected} />
              </section>
            )}
            {seriesGroups.length > 0 && (
              <section aria-labelledby="movies-series-rail-title" className="min-w-0">
                <div className="mb-3 flex items-baseline justify-between gap-3">
                  <h2 id="movies-series-rail-title" className="og-section-label text-base">Series</h2>
                  <button
                    type="button"
                    onClick={() => setShowSeries(true)}
                    className="text-xs font-medium text-[var(--accent-movies)]"
                  >
                    See all
                  </button>
                </div>
                <ul className="chip-scroller -mx-4 flex gap-4 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {seriesGroups.slice(0, 20).map((entry) => (
                    <li key={entry.name} className="shrink-0">
                      <button
                        type="button"
                        onClick={() => setSeriesOpen(entry)}
                        aria-label={`Open series ${entry.name}`}
                        className="group flex w-24 flex-col items-center gap-2 text-center"
                      >
                        <span className="block size-24 overflow-hidden rounded-full shadow-md ring-1 ring-[var(--border)] transition-transform duration-200 group-active:scale-95">
                          <MediaArtwork item={entry.artworkItem} shape="circle" monogram={entry.name} seed={entry.name} />
                        </span>
                        <span className="w-full truncate text-xs font-medium">{entry.name}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {showSeries && episodeGroups.length > 0 && (
              <section aria-labelledby="movies-series-heading">
                <h2 id="movies-series-heading" className="mb-3 text-lg font-semibold">Series</h2>
                <div className="space-y-5">
                  {episodeGroups.map((group) => (
                    <div key={group.key}>
                      <h3 className="mb-2 text-sm font-medium">
                        {group.series}
                        {group.season !== null ? ` · Season ${group.season}` : ''} · {group.episodes.length} episodes
                      </h3>
                      <MovieGrid items={group.episodes} onSelect={selectItem} onPlay={onPlay} onToggleWatchlist={toggleWatchlist} onLongPress={setActionItem} selectionMode={selectionMode} selectedIds={selectedIds} onToggleSelect={toggleSelected} />
                    </div>
                  ))}
                </div>
              </section>
            )}
            <section aria-labelledby="movies-library-heading">
              <h2 id="movies-library-heading" className="mb-3 text-lg font-semibold">All movies</h2>
              <MovieGrid items={filtered} onSelect={selectItem} onPlay={onPlay} onToggleWatchlist={toggleWatchlist} onLongPress={setActionItem} selectionMode={selectionMode} selectedIds={selectedIds} onToggleSelect={toggleSelected} />
            </section>
          </div>
        )}
      </div>

      {selectionMode && (
        <div className="fixed inset-x-3 bottom-[calc(var(--safe-area-bottom)+84px)] z-[60] mx-auto flex max-w-xl flex-wrap items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2 shadow-xl">
          <span className="px-2 text-sm font-semibold tabular-nums">{selectedIds.size} selected</span>
          <button
            type="button"
            disabled={selectedMovies.length === 0}
            onClick={() => void runBatch(selectedMovies.map((item) => setWatched(item, true)), 'Marked as watched.')}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 text-sm font-medium disabled:opacity-40"
          >
            <CheckCheck size={15} aria-hidden="true" /> Watched
          </button>
          <button
            type="button"
            disabled={selectedMovies.length === 0}
            onClick={() => void runBatch(selectedMovies.map((item) => setWatched(item, false)), 'Marked as unwatched.')}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 text-sm font-medium disabled:opacity-40"
          >
            <Check size={15} aria-hidden="true" /> Unwatched
          </button>
          <button
            type="button"
            disabled={selectedMovies.length === 0}
            onClick={() => void runBatch(selectedMovies.map((item) => ({ ...item, metadata: { ...item.metadata, favorite: true } })), 'Added to watchlist.')}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 text-sm font-medium disabled:opacity-40"
          >
            <Bookmark size={15} aria-hidden="true" /> Watchlist
          </button>
          <button
            type="button"
            disabled={selectedMovies.length === 0}
            onClick={() => {
              void Promise.all(selectedMovies.map((item) => useLibraryStore.getState().removeItem(item.id)))
                .then(() => setActionNotice('Removed from OG. The files on your device are untouched.'))
                .catch(() => setActionNotice('Some videos could not be removed.'))
                .finally(exitSelection);
            }}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 text-sm font-medium text-[var(--danger)] disabled:opacity-40"
          >
            <Trash2 size={15} aria-hidden="true" /> Remove
          </button>
          <button type="button" aria-label="Close selection" onClick={exitSelection} className="ml-auto grid size-11 place-items-center rounded-xl text-[var(--muted)] hover:bg-[var(--hover)]">
            <X size={17} aria-hidden="true" />
          </button>
        </div>
      )}
      {actionNotice && (
        <p role="status" className="fixed inset-x-4 bottom-[calc(var(--safe-area-bottom)+96px)] z-[70] mx-auto max-w-md rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-center text-xs text-[var(--muted)] shadow-lg">
          {actionNotice}
          <button type="button" onClick={() => setActionNotice(null)} className="ml-2 font-medium text-[var(--accent-ink)]">Dismiss</button>
        </p>
      )}
      {seriesOpen && (
        <SeriesSheet
          series={seriesOpen}
          onClose={() => setSeriesOpen(null)}
          onPlay={onPlay ? (item, queue) => onPlay(item, queue) : undefined}
          onSelect={(item) => { setSeriesOpen(null); selectItem(item); }}
        />
      )}
      {selected && (
        <MediaItemDetail
          item={selected}
          kind="video"
          onClose={() => setSelected(null)}
          onTrim={selected.sourcePath && canDeleteFromDevice(selected) ? () => { setTrimItem(selected); setSelected(null); } : undefined}
          onDelete={canDeleteFromDevice(selected) ? () => { setDeleteTarget(selected); setSelected(null); } : undefined}
          onRename={() => { setRenameItem(selected); setSelected(null); }}
          onPlay={onPlay ? (item) => { setSelected(null); onPlay(item, filtered); } : undefined}
          organizations={organizations}
          organizationError={itemSaveError}
          onOrganizationChange={(item, id, assigned) => void assignOrganization(item, id, assigned)}
          watched={isWatched(selected)}
          stats={statsLine(selected)}
          onItemChange={(updated) => setSelected(updated)}
          onToggleWatched={(item, watched) => {
            const next = setWatched(item, watched);
            setSelected(next);
            void updateItem(next).catch((error: unknown) =>
              setItemSaveError(error instanceof Error ? error.message : 'The watch state could not be saved.'),
            );
          }}
        />
      )}
      {actionItem && (
        <MediaActionsSheet
          item={actionItem}
          onClose={() => setActionItem(null)}
          onPlay={onPlay ? () => onPlay(actionItem, filtered) : undefined}
          onDetails={() => selectItem(actionItem)}
          onRename={() => setRenameItem(actionItem)}
          onTrim={actionItem.sourcePath && canDeleteFromDevice(actionItem) ? () => setTrimItem(actionItem) : undefined}
          onDelete={canDeleteFromDevice(actionItem) ? () => setDeleteTarget(actionItem) : undefined}
        />
      )}
      {renameItem && (
        <RenameDialog
          title="Rename video"
          initialValue={renameItem.title}
          hint="Changes the name inside OG. The file on your device keeps its own name."
          onCancel={() => { const target = renameItem; setRenameItem(null); if (target) setSelected(target); }}
          onSave={async (name) => {
            const next = {
              ...renameItem,
              title: name,
              metadata: { ...renameItem.metadata, originalName: renameItem.metadata.originalName ?? renameItem.title },
            };
            await useLibraryStore.getState().upsertItem(next);
            setSelected(next);
            setRenameItem(null);
            setActionNotice('Renamed.');
          }}
        />
      )}
      {trimItem && (
        <VideoTrimSheet
          item={trimItem}
          onClose={() => { const target = trimItem; setTrimItem(null); if (target) setSelected(target); }}
          onSaved={(trimmed) => {
            setTrimItem(null);
            setSelected(trimmed);
            setActionNotice('Saved a trimmed copy to Movies/OG.');
          }}
        />
      )}
      {deleteTarget && (
        <div className="fixed inset-0 z-[60] bg-[var(--scrim)]" role="presentation" onClick={cancelDelete}>
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-video-title"
            onClick={(event) => event.stopPropagation()}
            className="absolute inset-x-4 bottom-[calc(var(--safe-area-bottom)+16px)] mx-auto max-w-lg rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xl"
          >
            <h2 id="delete-video-title" className="text-lg font-semibold">Delete this video?</h2>
            <p className="mt-2 text-sm text-[var(--muted)]">
              {isMediaStoreVideo(deleteTarget.sourcePath ?? '')
                ? 'Delete this video from the device? Android will ask you to confirm.'
                : 'Delete this video from the device? This removes the file from storage; it cannot be undone.'}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={cancelDelete} className="min-h-11 rounded-lg border border-[var(--border)] px-4 text-sm">
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void deleteVideo(deleteTarget)}
                className="min-h-11 rounded-lg bg-[var(--danger)] px-4 text-sm font-semibold text-white disabled:opacity-60"
              >
                {deleting ? 'Deleting…' : 'Continue'}
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
