import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ArrowUpDown, Check, Disc3, Heart, Info, ListMusic, ListPlus, Music2, Play, Search, Shuffle, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { clsx } from 'clsx';
import { EmptyState } from '../../components/ui/EmptyState';
import { ScrollRail } from '../../components/ScrollRail';
import { useStore, type StoreApi } from 'zustand';
import type { OgItem } from '../../types/OgItem';
import { MediaArtwork } from '../media/MediaArtwork';
import { MediaItemDetail } from '../media/MediaItemDetail';
import { formatMediaTime, mediaDuration, mediaProvenance, metadataList, metadataNumber, metadataText } from '../media/metadata';
import { SMART_PLAYLISTS, type SmartPlaylistId } from '../../services/smartPlaylists';
import { matchesSearch } from '../../services/search/fields';
import { trackQuality } from '../../services/trackQuality';
import { MediaOrganizationBar } from '../media/MediaOrganizationBar';
import { useMediaOrganizations } from '../media/useMediaOrganizations';
import { useMediaOrganizationStore, type MediaOrganizationState } from '../../store/useMediaOrganizationStore';
import { useLibraryStore } from '../../store/useLibraryStore';
import { entryFrom, usePlayerStore } from '../../store/usePlayerStore';
import { LocationChips } from '../../components/filters/LocationChips';
import { volumeIdOf, volumesForItems } from '../../services/storageVolumes';
import { useStorageVolumesStore } from '../../store/useStorageVolumesStore';
import { useAppearanceStore } from '../../store/useAppearanceStore';
import { AudioBars } from '../../components/player/AudioBars';
import { TrackQueueActions } from '../../components/player/TrackQueueActions';
import { artworkForItem } from '../../services/coverArt';
import { isVoiceNote } from '../../services/voiceNotes';
import { fallbackPalette, paletteForArtwork, type ArtworkPalette } from '../../services/artworkPalette';
import { deviceScanner } from '../../platform/capacitor/deviceScanner';
import { getPlatform } from '../../platform/runtime';
import { MediaActionsSheet } from '../media/MediaActionsSheet';
import { RenameDialog } from '../../components/ui/RenameDialog';
import { Sheet } from '../../components/ui/Sheet';
import { EqualizerSheet } from '../../components/player/EqualizerSheet';
import { useEqualizerStore } from '../../store/useEqualizerStore';
import { describeEqualizer } from '../../services/equalizer';
import { AddToPlaylistSheet, PlaylistsSheet } from '../../components/music/PlaylistSheets';
import { ArtistSheet } from '../../components/music/ArtistSheet';
import { buildArtists, type MusicArtist } from '../../services/musicArtists';
import { usePlaylistStore } from '../../store/usePlaylistStore';
import { playlistTracks } from '../../services/playlists';
import type { Playlist } from '../../types/Playlist';

type MusicSort = 'recent' | 'title' | 'artist' | 'album' | 'duration' | 'played';
type MusicView = 'songs' | 'albums' | 'artists' | 'folders';
type DeleteMode = 'device-media' | 'device-file' | 'library';

const MUSIC_ACTIVE_CHIP = 'border-[var(--accent-music)] bg-[var(--accent-music-soft)] text-[var(--text)]';

function deletionModeFor(item: OgItem): DeleteMode {
  if (getPlatform().kind !== 'capacitor' || !item.sourcePath) return 'library';
  return item.sourcePath.startsWith('content://media/') ? 'device-media' : 'device-file';
}

export interface MusicModuleProps {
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

function visibleAudio(items: OgItem[]): OgItem[] {
  return items.filter((item) => item.kind === 'audio' && !item.flags.hidden && !item.flags.vault && !item.collections.includes('OG Trash'));
}

function compareTracks(a: OgItem, b: OgItem, sort: MusicSort): number {
  if (sort === 'recent') return b.createdAt - a.createdAt || a.title.localeCompare(b.title);
  if (sort === 'duration') return (mediaDuration(b) ?? 0) - (mediaDuration(a) ?? 0) || a.title.localeCompare(b.title);
  if (sort === 'played') return (metadataNumber(b, 'lastPlayedAt') ?? 0) - (metadataNumber(a, 'lastPlayedAt') ?? 0) || a.title.localeCompare(b.title);
  const keys = sort === 'artist' ? ['artist', 'artists'] : sort === 'album' ? ['album', 'albumTitle'] : [];
  return (keys.length ? metadataText(a, ...keys) ?? '' : a.title).localeCompare(keys.length ? metadataText(b, ...keys) ?? '' : b.title)
    || a.title.localeCompare(b.title);
}

function albumKey(item: OgItem): string {
  return `${metadataText(item, 'artist', 'artists') ?? ''}\u0000${metadataText(item, 'album', 'albumTitle') ?? ''}`;
}

/** The folder a track arrived from, for people who think in folders. */
function folderKey(item: OgItem): string {
  const raw = metadataText(item, 'relativePath', 'folder', 'folderName') ?? '';
  const parts = raw.split(/[\\/]/).filter(Boolean);
  if (parts.length === 0) return 'Unsorted';
  return parts.length > 1 ? parts.slice(0, -1).join(' / ') : parts[0];
}

export function MusicModule({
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
}: MusicModuleProps) {
  const [query, setQuery] = useState('');
  const [voiceNoteView, setVoiceNoteView] = useState(false);
  const [chartsOpen, setChartsOpen] = useState(false);
  const [equalizerOpen, setEqualizerOpen] = useState(false);
  const equalizerLabel = useEqualizerStore((state) => describeEqualizer(state.settings));
  const [playlistsOpen, setPlaylistsOpen] = useState(false);
  const [addToPlaylistItem, setAddToPlaylistItem] = useState<OgItem | null>(null);
  const [artistOpen, setArtistOpen] = useState<MusicArtist | null>(null);
  // Songs first: an album grid made it look as if only the first few dozen
  // tracks existed when a library was large.
  const [view, setView] = useState<MusicView>('songs');
  const [playlistId, setPlaylistId] = useState('');
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const playlists = usePlaylistStore((state) => state.playlists);
  const initializePlaylists = usePlaylistStore((state) => state.initialize);
  const removeFromPlaylist = usePlaylistStore((state) => state.removeItem);
  const activePlaylist = playlists.find((playlist) => playlist.id === playlistId) ?? null;
  const [genre, setGenre] = useState('');
  const [smart, setSmart] = useState<SmartPlaylistId | ''>('');
  const [organizationId, setOrganizationId] = useState('');
  const [volumeFilter, setVolumeFilter] = useState('all');
  const [sort, setSort] = useState<MusicSort>('recent');
  const [selected, setSelected] = useState<OgItem | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanCount, setScanCount] = useState<number | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [itemSaveError, setItemSaveError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<OgItem | null>(null);
  const deleteMode = deleteTarget ? deletionModeFor(deleteTarget) : 'library';
  const [deleting, setDeleting] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [actionItem, setActionItem] = useState<OgItem | null>(null);
  const [renameItem, setRenameItem] = useState<OgItem | null>(null);
  const cancelDelete = () => {
    const target = deleteTarget;
    setDeleteTarget(null);
    if (target) setSelected(target);
  };
  const longPressTimer = useRef<number | null>(null);
  const longPressFired = useRef(false);
  const scrollRef = useRef<HTMLElement | null>(null);
  const cancelLongPress = () => {
    if (longPressTimer.current !== null) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };
  const beginLongPress = (item: OgItem) => {
    longPressFired.current = false;
    cancelLongPress();
    longPressTimer.current = window.setTimeout(() => {
      longPressTimer.current = null;
      longPressFired.current = true;
      setActionItem(item);
    }, 450);
  };
  const { organizations, create: createOrganization, remove: removeOrganization } = useMediaOrganizations(organizationStore);
  const organizationError = useStore(organizationStore, (state) => state.error);
  const nativeVolumes = useStorageVolumesStore((state) => state.volumes);
  const allAudio = useMemo(
    () => visibleAudio(items).filter((item) => volumeFilter === 'all' || volumeIdOf(item) === volumeFilter),
    [items, volumeFilter],
  );
  const storageVolumes = useMemo(() => volumesForItems(allAudio, nativeVolumes), [allAudio, nativeVolumes]);
  const voiceNotes = useMemo(() => allAudio.filter(isVoiceNote), [allAudio]);
  const songs = useMemo(() => allAudio.filter((item) => !isVoiceNote(item)), [allAudio]);
  const audio = voiceNoteView ? voiceNotes : songs;
  const topTracks = useMemo(
    () => [...songs]
      .filter((item) => Number(item.metadata.playCount ?? 0) > 0)
      .sort((a, b) => Number(b.metadata.playCount ?? 0) - Number(a.metadata.playCount ?? 0) || a.title.localeCompare(b.title))
      .slice(0, 50),
    [songs],
  );
  const playingEntry = usePlayerStore((state) => state.current);
  const isPlaying = usePlayerStore((state) => state.isPlaying);
  const shuffle = usePlayerStore((state) => state.shuffle);
  const toggleShuffle = usePlayerStore((state) => state.toggleShuffle);
  const enqueueTracks = usePlayerStore((state) => state.enqueue);
  const genres = useMemo(
    () => [...new Set(audio.flatMap((item) => metadataList(item, 'genres', 'genre')))].sort((a, b) => a.localeCompare(b)),
    [audio],
  );
  const smartPick = SMART_PLAYLISTS.find((playlist) => playlist.id === smart);
  const visibleSmartPlaylists = useMemo(
    () => SMART_PLAYLISTS.filter((playlist) =>
      !playlist.id.startsWith('decade-') || playlist.pick(audio).length > 0,
    ),
    [audio],
  );
  useEffect(() => {
    void initializePlaylists().catch(() => undefined);
  }, [initializePlaylists]);

  const playlistSelection = useMemo(
    () => (activePlaylist ? playlistTracks(activePlaylist, audio) : null),
    [activePlaylist, audio],
  );

  const filtered = useMemo(() => {
    const base = playlistSelection ?? (smartPick ? smartPick.pick(audio) : audio);
    return base.filter((item) => {
      const itemGenres = metadataList(item, 'genres', 'genre');
      // Artist, album, genre, file name, folder and tags all match, not just the title.
      return matchesSearch(item, query) && (!genre || itemGenres.includes(genre))
        && (!organizationId || item.organizationIds?.includes(organizationId));
    }).sort((a, b) => compareTracks(a, b, sort));
  }, [audio, genre, organizationId, playlistSelection, query, sort, smartPick]);

  const groups = useMemo(() => {
    const map = new Map<string, OgItem[]>();
    const keyFor = (item: OgItem) =>
      view === 'songs'
        ? 'all'
        : view === 'artists'
        ? metadataText(item, 'artist', 'artists') ?? 'Unknown artist'
        : view === 'folders'
          ? folderKey(item)
          : albumKey(item);
    filtered.forEach((item) => map.set(keyFor(item), [...(map.get(keyFor(item)) ?? []), item]));
    return [...map.entries()].map(([key, tracks]) => {
      if (view === 'songs') {
        return { key, artist: '', album: 'All songs', tracks };
      }
      if (view === 'artists') {
        const artist = key || 'Unknown artist';
        return { key, artist: `${tracks.length} ${tracks.length === 1 ? 'track' : 'tracks'}`, album: artist, tracks };
      }
      if (view === 'folders') {
        return { key, artist: `${tracks.length} ${tracks.length === 1 ? 'track' : 'tracks'}`, album: key, tracks };
      }
      const [artist, album] = key.split('\u0000');
      return { key, artist, album, tracks };
    }).sort((a, b) => {
      if (view === 'songs') return 0;
      if (view !== 'albums') return a.album.localeCompare(b.album) || a.artist.localeCompare(b.artist);
      if (sort === 'artist') return a.artist.localeCompare(b.artist) || a.album.localeCompare(b.album);
      if (sort === 'album' || sort === 'title') return a.album.localeCompare(b.album) || a.artist.localeCompare(b.artist);
      if (sort === 'duration') return (mediaDuration(b.tracks[0]) ?? 0) - (mediaDuration(a.tracks[0]) ?? 0);
      if (sort === 'played') return (metadataNumber(b.tracks[0], 'lastPlayedAt') ?? 0) - (metadataNumber(a.tracks[0], 'lastPlayedAt') ?? 0);
      return (b.tracks[0]?.createdAt ?? 0) - (a.tracks[0]?.createdAt ?? 0) || a.album.localeCompare(b.album);
    });
  }, [filtered, sort, view]);

  const artistGroups = useMemo(() => buildArtists(filtered), [filtered]);

  const selectItem = (item: OgItem) => {
    onSelect?.(item);
    setSelected(item);
  };
  useEffect(() => {
    if (!initialItemId) return;
    const item = allAudio.find((candidate) => candidate.id === initialItemId);
    if (!item) return;
    onSelect?.(item);
    setSelected(item);
    onItemOpened?.();
  }, [allAudio, initialItemId, onItemOpened, onSelect]);
  const toggleSelected = (id: string) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const exitSelection = () => {
    setSelectionMode(false);
    setSelectedIds(new Set());
  };
  const selectedTracks = filtered.filter((item) => selectedIds.has(item.id));
  const clearFilters = () => {
    setQuery('');
    setGenre('');
    setSmart('');
    setOrganizationId('');
    setPlaylistId('');
  };
  const updateItem = onUpdateItem ?? ((item: OgItem) => useLibraryStore.getState().upsertItem(item));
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
    await Promise.all(items.filter((item) => item.organizationIds?.includes(id)).map((item) =>
      updateItem({ ...item, organizationIds: item.organizationIds?.filter((organizationId) => organizationId !== id) }),
    ));
    await removeOrganization(id);
  };
  const coverStyle = useAppearanceStore((state) => state.coverStyle);
  const feature = groups[0]?.tracks[0];
  const featuredArtwork = useMemo(() => (feature ? artworkForItem(feature, coverStyle) : null), [coverStyle, feature]);
  const [musicPalette, setMusicPalette] = useState<ArtworkPalette>(() => fallbackPalette('og-music'));

  useEffect(() => {
    let cancelled = false;
    setMusicPalette(fallbackPalette(feature?.id ?? 'og-music'));
    if (featuredArtwork) {
      void paletteForArtwork(featuredArtwork, feature?.id ?? 'og-music').then((result) => {
        if (!cancelled) setMusicPalette(result);
      });
    }
    return () => { cancelled = true; };
  }, [feature?.id, featuredArtwork]);

  const scanDevice = async () => {
    if (!onScanDevice) return;
    setScanning(true);
    setScanError(null);
    try {
      setScanCount(await onScanDevice());
    } catch (error) {
      setScanError(error instanceof Error ? error.message : String(error));
    } finally {
      setScanning(false);
    }
  };

  return (
    <section ref={scrollRef} aria-labelledby="music-title" aria-busy={loading || scanning} className="og-immersive-scroll flex h-full min-h-0 flex-col overflow-y-auto bg-[var(--bg)] text-[var(--text)]">
      <ScrollRail targetRef={scrollRef} label="Music" refreshKey={`${audio.length}:${voiceNoteView}`} />
      <header
        data-artwork-tone="true"
        className={clsx('relative isolate flex-none overflow-hidden border-b border-[var(--border)] px-4 pb-4 pt-5 sm:px-6', audio.length === 0 && !loading && 'hidden')}
        style={{
          '--music-tone': musicPalette.primary,
          '--music-glow': musicPalette.glow,
          '--music-soft': musicPalette.soft,
          '--ambient-a': musicPalette.aura,
          '--ambient-b': musicPalette.haze,
          '--ambient-c': musicPalette.depth,
          '--ambient-base': 'var(--bg)',
        } as CSSProperties}
      >
        <div aria-hidden="true" className="og-artwork-ambient" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{ zIndex: -9, background: 'color-mix(in srgb, var(--bg) 12%, transparent)' }}
        />
        <div className="mx-auto w-full max-w-6xl">
          <div className={clsx('mb-3 flex items-center gap-3', audio.length === 0 && 'hidden')}>
            {feature ? (
              <button
                type="button"
                onClick={() => selectItem(feature)}
                aria-label={`View featured album ${metadataText(feature, 'album', 'albumTitle') ?? feature.title}`}
                className="relative size-14 shrink-0 overflow-hidden rounded-xl shadow-sm"
              >
                <MediaArtwork item={feature} />
              </button>
            ) : (
              <span className="grid size-14 shrink-0 place-items-center rounded-xl bg-[var(--accent-music-soft)] text-[var(--accent-music)]">
                <Disc3 size={22} aria-hidden="true" />
              </span>
            )}
            <div className="min-w-0 flex-1">
              <h1 id="music-title" className="sr-only">Music</h1>
              <p className="truncate text-sm font-medium">
                {audio.length} {audio.length === 1 ? 'track' : 'tracks'}
              </p>
              <p className="truncate text-xs text-[var(--muted)]">
                {view === 'songs' ? `${filtered.length} shown` : `${groups.length} ${view === 'albums' ? (groups.length === 1 ? 'album' : 'albums') : view === 'artists' ? (groups.length === 1 ? 'artist' : 'artists') : (groups.length === 1 ? 'folder' : 'folders')}`}
                {activePlaylist ? ` · ${activePlaylist.name}` : ''}
              </p>
            </div>
            {audio.length > 0 && onPlay && (
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => filtered[0] && onPlay(filtered[0], filtered)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl og-glass-btn px-3 text-xs font-semibold text-[var(--bg)]"
                >
                  <Play aria-hidden="true" size={14} fill="currentColor" /> Play
                </button>
                <button
                  type="button"
                  aria-label="Shuffle all music"
                  onClick={() => {
                    if (!shuffle) toggleShuffle();
                    const pool = filtered.length > 0 ? filtered : audio;
                    onPlay(pool[Math.floor(Math.random() * pool.length)], pool);
                  }}
                  className="grid size-11 place-items-center rounded-xl border border-[var(--border)] text-[var(--muted)] transition-colors hover:bg-[var(--hover)]"
                >
                  <Shuffle aria-hidden="true" size={15} />
                </button>
              </div>
            )}
          </div>
          <div className="mb-3 flex flex-col items-stretch gap-2 min-[380px]:flex-row min-[380px]:items-center">
            <label className="flex min-h-12 min-w-0 flex-1 items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3">
              <Search aria-hidden="true" size={17} className="shrink-0 text-[var(--muted)]" />
              <span className="sr-only">Search music</span>
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search music"
                className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[var(--muted-2)]"
              />
            </label>
            <label className="flex min-h-12 shrink-0 items-center rounded-lg border border-[var(--border)] bg-[var(--surface)] pl-2.5 pr-1 text-sm">
              <ArrowUpDown aria-hidden="true" size={15} className="mr-1 shrink-0 text-[var(--muted)]" />
              <select aria-label="Sort music" value={sort} onChange={(event) => setSort(event.target.value as MusicSort)} className="h-11 max-w-32 bg-transparent text-[var(--text)]">
                <option value="recent">Recently added</option>
                <option value="title">Title</option>
                <option value="artist">Artist</option>
                <option value="album">Album</option>
                <option value="duration">Longest</option>
                <option value="played">Recently played</option>
              </select>
            </label>
          </div>
          <div className="chip-scroller -mx-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <div role="group" aria-label="Music filters" className="flex w-max gap-2">
              <LocationChips
                volumes={storageVolumes}
                activeId={volumeFilter}
                onChange={setVolumeFilter}
                accentClass={MUSIC_ACTIVE_CHIP}
              />
              <MediaOrganizationBar
                embedded
                organizations={organizations}
                activeId={voiceNoteView ? 'voice-notes' : organizationId}
                activeChipClass={MUSIC_ACTIVE_CHIP}
                onSelect={(id) => {
                  setVoiceNoteView(false);
                  setOrganizationId(id);
                }}
                onCreate={createOrganization}
                onRemove={deleteOrganization}
              />
              {(['songs', 'albums', 'artists', 'folders'] as MusicView[]).map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={view === option}
                  onClick={() => setView(option)}
                  className={`min-h-11 shrink-0 rounded-full border px-3 text-sm capitalize ${view === option ? MUSIC_ACTIVE_CHIP : 'border-[var(--border)] text-[var(--muted)] hover:bg-[var(--hover)]'}`}
                >
                  {option}
                </button>
              ))}
              <button
                type="button"
                aria-pressed={selectionMode}
                onClick={() => (selectionMode ? exitSelection() : setSelectionMode(true))}
                className={`min-h-11 shrink-0 rounded-full border px-3 text-sm ${selectionMode ? MUSIC_ACTIVE_CHIP : 'border-[var(--border)] text-[var(--muted)] hover:bg-[var(--hover)]'}`}
              >
                {selectionMode ? 'Selecting' : 'Select'}
              </button>
              <button
                type="button"
                aria-haspopup="dialog"
                aria-pressed={Boolean(activePlaylist)}
                onClick={() => setPlaylistsOpen(true)}
                className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm ${activePlaylist ? MUSIC_ACTIVE_CHIP : 'border-[var(--border)] text-[var(--muted)] hover:bg-[var(--hover)]'}`}
              >
                <ListMusic size={14} aria-hidden="true" /> {activePlaylist ? activePlaylist.name : 'Playlists'}
                {playlists.length > 0 && !activePlaylist && <span className="text-xs text-[var(--muted-2)]">{playlists.length}</span>}
              </button>
              <button
                type="button"
                aria-haspopup="dialog"
                aria-label={`Equalizer, ${equalizerLabel}`}
                title="Ten-band equalizer with presets"
                onClick={() => setEqualizerOpen(true)}
                className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-[var(--border)] px-3 text-sm text-[var(--muted)] hover:bg-[var(--hover)]"
              >
                <SlidersHorizontal size={14} aria-hidden="true" /> Equalizer
                {equalizerLabel !== 'Off' && <span className="text-xs text-[var(--accent-ink)]">{equalizerLabel}</span>}
              </button>
              <button
                type="button"
                aria-haspopup="dialog"
                title="See the most-played tracks with their play counts"
                onClick={() => setChartsOpen(true)}
                className="min-h-11 shrink-0 rounded-full border border-[var(--border)] px-3 text-sm text-[var(--muted)] hover:bg-[var(--hover)]"
              >
                Top charts
              </button>
              {visibleSmartPlaylists.map((playlist) => (
                <button
                  key={playlist.id}
                  type="button"
                  title={playlist.description}
                  aria-pressed={smart === playlist.id}
                  onClick={() => {
                    setVoiceNoteView(false);
                    setSmart(smart === playlist.id ? '' : playlist.id);
                  }}
                  className={`min-h-11 shrink-0 rounded-full border px-3 text-sm ${smart === playlist.id ? MUSIC_ACTIVE_CHIP : 'border-[var(--border)] text-[var(--muted)] hover:bg-[var(--hover)]'}`}
                >
                  {playlist.label}
                </button>
              ))}
              <button
                type="button"
                aria-pressed={genre === ''}
                onClick={() => {
                  setVoiceNoteView(false);
                  setGenre('');
                }}
                className={`min-h-11 shrink-0 rounded-full border px-3 text-sm ${genre === '' ? MUSIC_ACTIVE_CHIP : 'border-[var(--border)] text-[var(--muted)] hover:bg-[var(--hover)]'}`}
              >
                All genres
              </button>
              {genres.map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={genre === value}
                  onClick={() => {
                    setVoiceNoteView(false);
                    setGenre(genre === value ? '' : value);
                  }}
                  className={`min-h-11 shrink-0 rounded-full border px-3 text-sm ${genre === value ? MUSIC_ACTIVE_CHIP : 'border-[var(--border)] text-[var(--muted)] hover:bg-[var(--hover)]'}`}
                >
                  {value}
                </button>
              ))}
              {voiceNotes.length > 0 && (
                <button
                  type="button"
                  aria-pressed={voiceNoteView}
                  title="WhatsApp and other chat voice notes are kept out of Songs"
                  onClick={() => {
                    setVoiceNoteView((active) => !active);
                    setSmart('');
                    setGenre('');
                    setOrganizationId('');
                  }}
                  className={`min-h-11 shrink-0 rounded-full border px-3 text-sm ${voiceNoteView ? MUSIC_ACTIVE_CHIP : 'border-[var(--border)] text-[var(--muted)] hover:bg-[var(--hover)]'}`}
                >
                  Voice notes {voiceNotes.length}
                </button>
              )}
            </div>
          </div>
          {organizationError && <p role="status" className="mt-2 text-xs text-[var(--danger)]">{organizationError}</p>}
        </div>
      </header>

      <div className={clsx('mx-auto w-full max-w-6xl flex-1 px-4 pb-[calc(var(--space-16)+var(--space-10)+var(--safe-area-bottom))] sm:px-6', audio.length === 0 && 'pt-4', audio.length > 0 && 'py-5')}>
        {loading ? (
          <div role="status" aria-label="Loading music" className="space-y-5">
            <span className="sr-only">Loading music…</span>
            {[0, 1, 2].map((group) => (
              <div key={group} aria-hidden="true" className="space-y-3">
                <div className="h-5 w-36 animate-pulse rounded bg-[var(--surface-2)]" />
                {[0, 1, 2].map((row) => <div key={row} className="h-16 animate-pulse rounded-xl bg-[var(--surface)]" />)}
              </div>
            ))}
          </div>
        ) : error ? (
          <div role="alert" className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-5 py-10 text-center">
            <Music2 aria-hidden="true" size={28} className="mx-auto mb-3 text-[var(--accent-music)]" />
            <h2 className="font-semibold">Music couldn’t be loaded</h2>
            <p className="mt-2 text-sm text-[var(--muted)]">{error}</p>
            {onRetry && <button type="button" onClick={onRetry} className="mt-4 min-h-12 rounded-lg og-glass-btn px-5 text-sm font-semibold text-[var(--bg)]">Try again</button>}
          </div>
        ) : audio.length === 0 ? (
          <div className="mx-auto flex min-h-[56dvh] w-full max-w-md items-center">
            <div className="w-full rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
            <EmptyState
              icon={Disc3}
              art="music"
              tone={{ icon: 'var(--accent-music)', soft: 'var(--accent-music-soft)' }}
              hint={['MP3', 'FLAC', 'M4A', 'WAV', 'OGG']}
              title="No music yet"
              description={
                onScanDevice ? 'Scan this device to find the music already on it.' : 'Device scanning is available in the Android app.'
              }
              action={
                onScanDevice
                  ? { label: scanning ? 'Scanning…' : 'Scan device', onClick: () => void scanDevice(), disabled: scanning }
                  : undefined
              }
              footer={
                <>
                  {scanning && <p role="status">Scanning device files…</p>}
                  {!scanning && scanError && <p role="alert" className="text-[var(--danger)]">{scanError}</p>}
                  {!scanning && !scanError && scanCount !== null && <p>Found {scanCount} device files.</p>}
                </>
              }
            />
            </div>
          </div>
        ) : filtered.length === 0 ? (
          <div role="status" className="flex min-h-48 flex-col items-center justify-center text-center">
            <h2 className="font-semibold">{smart === 'liked' ? 'No liked tracks yet' : 'No music matches those filters'}</h2>
            <p className="mt-2 max-w-xs text-sm text-[var(--muted)]">
              {smart === 'liked'
                ? 'Open the options on any track and choose “Add to Liked” to build this list.'
                : 'Try a different search or clear the selected genre.'}
            </p>
            <button type="button" onClick={clearFilters} className="mt-4 min-h-12 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 text-sm font-medium hover:bg-[var(--hover)]">Clear search and filters</button>
          </div>
        ) : (
          <div className="space-y-7">
            {view !== 'songs' && view !== 'artists' && groups.length > 0 && (
              <section
                aria-label="Featured album"
                className="relative isolate overflow-hidden rounded-2xl bg-[var(--surface-2)] p-4 sm:p-6"
                style={{
                  '--ambient-a': musicPalette.aura,
                  '--ambient-b': musicPalette.haze,
                  '--ambient-c': musicPalette.depth,
                  '--ambient-base': 'var(--surface-2)',
                } as CSSProperties}
              >
                <div aria-hidden="true" className="og-artwork-ambient" />
                <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-25" style={{ zIndex: -9 }}>
                  <MediaArtwork item={groups[0].tracks[0]} />
                </div>
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{ zIndex: -8, background: 'linear-gradient(90deg, color-mix(in srgb, var(--bg) 64%, transparent), color-mix(in srgb, var(--bg) 8%, transparent))' }}
                />
                <div className="flex items-center gap-4">
                  <div className="h-24 w-24 shrink-0 overflow-hidden rounded-xl shadow-lg sm:h-32 sm:w-32">
                    <MediaArtwork item={groups[0].tracks[0]} />
                  </div>
                  <div className="min-w-0">
                    <p className="og-section-label text-sm text-[var(--accent-music)]">In your library</p>
                    <h2 className="mt-1 truncate text-xl font-semibold sm:text-2xl">{groups[0].album || 'Songs'}</h2>
                    <p className="truncate text-sm text-[var(--muted)]">{groups[0].artist ? `${groups[0].artist} · ` : ''}{groups[0].tracks.length} {groups[0].tracks.length === 1 ? 'track' : 'tracks'}</p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {onPlay && (
                        <button
                          type="button"
                          onClick={() => onPlay(groups[0].tracks[0], groups[0].tracks)}
                          className="og-glass-btn inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-[var(--bg)] sm:px-4"
                        >
                          <Play aria-hidden="true" size={14} fill="currentColor" /> Play album
                        </button>
                      )}
                      <button type="button" onClick={() => selectItem(groups[0].tracks[0])} className="min-h-11 rounded-lg border border-[var(--border-2)] px-3 text-sm font-medium hover:bg-[var(--hover)] sm:px-4">
                        Explore album
                      </button>
                    </div>
                  </div>
                </div>
              </section>
            )}
            {view === 'songs' && !voiceNoteView && artistGroups.length > 0 && (
              <section aria-labelledby="music-artists-title" className="min-w-0">
                <div className="mb-3 flex items-baseline justify-between gap-3">
                  <h2 id="music-artists-title" className="og-section-label text-base">Artists</h2>
                  <button
                    type="button"
                    onClick={() => setView('artists')}
                    className="text-xs font-medium text-[var(--accent-music)]"
                  >
                    See all
                  </button>
                </div>
                <ul className="chip-scroller -mx-4 flex gap-4 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {artistGroups.slice(0, 20).map((entry) => (
                    <li key={entry.name} className="shrink-0">
                      <button
                        type="button"
                        onClick={() => setArtistOpen(entry)}
                        aria-label={`Open artist ${entry.name}`}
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
            {view === 'artists' ? (
              <section aria-labelledby="music-artist-grid-title">
                <h2 id="music-artist-grid-title" className="sr-only">Artists</h2>
                <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                  {artistGroups.map((entry) => (
                    <li key={entry.name}>
                      <button
                        type="button"
                        onClick={() => setArtistOpen(entry)}
                        aria-label={`Open artist ${entry.name}`}
                        className="group flex w-full flex-col items-center gap-2 rounded-2xl p-3 text-center hover:bg-[var(--hover)]"
                      >
                        <span className="block aspect-square w-full max-w-40 overflow-hidden rounded-full shadow-lg ring-1 ring-[var(--border)] transition-transform duration-200 group-active:scale-95">
                          <MediaArtwork item={entry.artworkItem} shape="circle" monogram={entry.name} seed={entry.name} />
                        </span>
                        <span className="block max-w-full truncate text-sm font-semibold">{entry.name}</span>
                        <span className="block text-xs text-[var(--muted)]">
                          {entry.tracks.length} {entry.tracks.length === 1 ? 'track' : 'tracks'}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : groups.map((group, groupIndex) => (
              <section key={group.key} aria-labelledby={`music-group-${groupIndex}`}>
                <div className="mb-2 flex items-baseline justify-between gap-3">
                  <div className="min-w-0">
                    <h2 id={`music-group-${groupIndex}`} className="truncate text-base font-semibold">{group.album || 'Songs'}</h2>
                    {group.artist && <p className="truncate text-xs text-[var(--muted)]">{group.artist}</p>}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <span className="text-xs tabular-nums text-[var(--muted)]">{group.tracks.length} {group.tracks.length === 1 ? 'track' : 'tracks'}</span>
                    {onPlay && (
                      <button
                        type="button"
                        onClick={() => onPlay(group.tracks[0], group.tracks)}
                        aria-label={`Play ${group.album || 'songs'}`}
                        className="grid size-11 place-items-center rounded-full text-[var(--accent-music)] hover:bg-[var(--hover)]"
                      >
                        <Play aria-hidden="true" size={15} fill="currentColor" />
                      </button>
                    )}
                  </div>
                </div>
                <ul className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--surface)]">
                  {group.tracks.map((item, index) => {
                    const duration = mediaDuration(item);
                    const provenance = mediaProvenance(item);
                    return (
                      <li key={item.id} className={clsx('flex min-h-16 items-center gap-3 px-3 py-2', selectionMode && selectedIds.has(item.id) && 'bg-[var(--accent-music-soft)]')}>
                        {selectionMode && (
                          <span
                            aria-hidden="true"
                            className={clsx(
                              'grid size-6 shrink-0 place-items-center rounded-full border',
                              selectedIds.has(item.id)
                                ? 'border-[var(--accent-music)] bg-[var(--accent-music)] text-[var(--bg)]'
                                : 'border-[var(--border-2)] text-transparent',
                            )}
                          >
                            <Check size={13} />
                          </span>
                        )}
                        <span className="w-5 shrink-0 text-center font-mono text-xs tabular-nums text-[var(--muted)]">
                          {playingEntry?.id === item.id ? (
                            <AudioBars playing={isPlaying} className="mx-auto text-[var(--accent-music)]" />
                          ) : (
                            index + 1
                          )}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            if (longPressFired.current) {
                              longPressFired.current = false;
                              return;
                            }
                            if (selectionMode) {
                              toggleSelected(item.id);
                              return;
                            }
                            if (onPlay) onPlay(item, group.tracks);
                            else selectItem(item);
                          }}
                          onPointerDown={(event) => {
                            // A swallowed mouse click must not leave the flag stuck.
                            if (event.pointerType === 'mouse') {
                              longPressFired.current = false;
                              return;
                            }
                            beginLongPress(item);
                          }}
                          onPointerUp={cancelLongPress}
                          onPointerMove={cancelLongPress}
                          onPointerLeave={cancelLongPress}
                          onPointerCancel={cancelLongPress}
                          onContextMenu={(event) => {
                            event.preventDefault();
                            if (selectionMode) toggleSelected(item.id);
                            else setActionItem(item);
                          }}
                          aria-pressed={selectionMode ? selectedIds.has(item.id) : undefined}
                          aria-label={selectionMode ? `${selectedIds.has(item.id) ? 'Deselect' : 'Select'} ${item.title}` : onPlay ? `Play ${item.title}` : `View details for ${item.title}`}
                          className="flex min-w-0 flex-1 items-center gap-3 rounded-md text-left focus-visible:outline focus-visible:outline-[var(--focus-ring-width)] focus-visible:outline-[var(--accent-music)]"
                        >
                          <span className="h-11 w-11 shrink-0">
                            <MediaArtwork item={item} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5 text-sm font-medium">
                              <span className="truncate">{item.title}</span>
                              {item.metadata.favorite === true && (
                                <Heart aria-label="Liked" size={12} fill="currentColor" className="shrink-0 text-[var(--accent-music)]" />
                              )}
                            </span>
                            <span className="block truncate text-xs text-[var(--muted)]">
                              {[
                                metadataText(item, 'artist', 'artists') ?? group.artist,
                                metadataList(item, 'genres', 'genre')[0],
                              ].filter(Boolean).join(' · ')}
                              {duration !== undefined && (
                                <span className="font-mono tabular-nums sm:hidden"> · {formatMediaTime(duration)}</span>
                              )}
                            </span>
                            {provenance && (
                              <span className="mt-0.5 block truncate text-xs text-[var(--muted-2)]">{provenance}</span>
                            )}
                            {(() => {
                              const quality = trackQuality(item);
                              if (!quality.lossless && !quality.hiRes) return null;
                              return (
                                <span className="mt-1 inline-flex gap-1 align-middle">
                                  {quality.lossless && <span className="rounded-md bg-[var(--surface-2)] px-1.5 py-0.5 text-xs font-medium text-[var(--text-2)]">Lossless</span>}
                                  {quality.hiRes && <span className="rounded-md bg-[var(--accent-music-soft)] px-1.5 py-0.5 text-xs font-medium text-[var(--accent-ink)]">Hi-Res</span>}
                                </span>
                              );
                            })()}
                          </span>
                        </button>
                        <span className="hidden shrink-0 font-mono text-xs tabular-nums text-[var(--muted)] sm:block">{duration === undefined ? '—' : formatMediaTime(duration)}</span>
                        <button
                          type="button"
                          onClick={() => selectItem(item)}
                          aria-label={`Details for ${item.title}`}
                          className="flex min-h-12 min-w-12 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--hover)] hover:text-[var(--text)]"
                        >
                          <Info aria-hidden="true" size={17} />
                        </button>
                        <TrackQueueActions
                          item={item}
                          onUpdateItem={onUpdateItem}
                          onAddToPlaylist={() => setAddToPlaylistItem(item)}
                          onRemoveFromPlaylist={activePlaylist ? () => void removeFromPlaylist(activePlaylist.id, item.id).catch(() => undefined) : undefined}
                        />
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>

      {equalizerOpen && <EqualizerSheet onClose={() => setEqualizerOpen(false)} />}
      {artistOpen && (
        <ArtistSheet
          artist={artistOpen}
          onClose={() => setArtistOpen(null)}
          onPlay={onPlay ? (item, queue) => onPlay(item, queue) : undefined}
          onSelect={(item) => { setArtistOpen(null); selectItem(item); }}
          onShuffle={onPlay ? () => {
            if (!shuffle) toggleShuffle();
            const pool = artistOpen.tracks;
            onPlay(pool[Math.floor(Math.random() * pool.length)], pool);
          } : undefined}
        />
      )}
      {playlistsOpen && (
        <PlaylistsSheet
          activeId={playlistId}
          onClose={() => setPlaylistsOpen(false)}
          counts={new Map(playlists.map((playlist) => [playlist.id, playlistTracks(playlist, audio).length]))}
          onOpen={(playlist: Playlist) => {
            setPlaylistId(playlist.id);
            setSmart('');
            setGenre('');
            setOrganizationId('');
            setPlaylistsOpen(false);
          }}
        />
      )}
      {addToPlaylistItem && (
        <AddToPlaylistSheet
          item={addToPlaylistItem}
          onClose={() => setAddToPlaylistItem(null)}
          onAdded={() => setActionNotice('Added to playlist.')}
        />
      )}
      {chartsOpen && (
        <Sheet labelledBy="top-charts-title" onClose={() => setChartsOpen(false)} size="full">
          <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-4 sm:px-6">
            <div className="min-w-0">
              <p className="og-section-label text-sm text-[var(--muted)]">Your listening</p>
              <h2 id="top-charts-title" className="og-section-label mt-0.5 text-xl">Top charts</h2>
            </div>
            <button type="button" aria-label="Close top charts" onClick={() => setChartsOpen(false)} className="grid size-11 shrink-0 place-items-center rounded-xl text-[var(--muted)] hover:bg-[var(--hover)]">
              <X size={18} />
            </button>
          </div>
          <div className="px-3 pb-4 sm:px-5">
            {topTracks.length === 0 ? (
              <p className="px-3 py-10 text-center text-sm text-[var(--muted)]">Play a track to start the chart.</p>
            ) : (
              <ol className="space-y-1">
                {topTracks.map((item, index) => {
                  const plays = Number(item.metadata.playCount ?? 0);
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setChartsOpen(false);
                          if (onPlay) onPlay(item, songs);
                          else selectItem(item);
                        }}
                        aria-label={`Play ${item.title}, ${plays} plays`}
                        className="flex min-h-16 w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-[var(--hover)]"
                      >
                        <span className="w-6 shrink-0 text-center font-mono text-sm font-semibold tabular-nums text-[var(--muted)]">{index + 1}</span>
                        <span className="size-11 shrink-0 overflow-hidden rounded-lg">
                          <MediaArtwork item={item} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{item.title}</span>
                          <span className="block truncate text-xs text-[var(--muted)]">
                            {metadataText(item, 'artist', 'artists') ?? 'Unknown artist'}
                          </span>
                        </span>
                        <span className="shrink-0 rounded-full bg-[var(--accent-music-soft)] px-2.5 py-1 text-xs font-semibold tabular-nums text-[var(--accent-ink)]">
                          {plays} {plays === 1 ? 'play' : 'plays'}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        </Sheet>
      )}
      {selectionMode && (
        <div className="fixed inset-x-3 bottom-[calc(var(--safe-area-bottom)+84px)] z-[60] mx-auto flex max-w-xl flex-wrap items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2 shadow-xl">
          <span className="px-2 text-sm font-semibold tabular-nums">{selectedIds.size} selected</span>
          <button
            type="button"
            disabled={selectedTracks.length === 0}
            onClick={() => {
              selectedTracks.forEach((track) => enqueueTracks(entryFrom(track), 'later'));
              setActionNotice(`${selectedTracks.length} tracks added to the queue.`);
              exitSelection();
            }}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 text-sm font-medium disabled:opacity-40"
          >
            <ListPlus size={15} aria-hidden="true" /> Queue
          </button>
          <button
            type="button"
            disabled={selectedTracks.length === 0}
            onClick={() => {
              void Promise.all(selectedTracks.map((track) =>
                updateItem({ ...track, metadata: { ...track.metadata, favorite: true } }),
              ))
                .then(() => setActionNotice('Added to Liked.'))
                .catch(() => setActionNotice('Some tracks could not be liked.'))
                .finally(exitSelection);
            }}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 text-sm font-medium disabled:opacity-40"
          >
            <Heart size={15} aria-hidden="true" /> Like
          </button>
          <button
            type="button"
            disabled={selectedTracks.length === 0}
            onClick={() => {
              void Promise.all(selectedTracks.map((track) => useLibraryStore.getState().removeItem(track.id)))
                .then(() => setActionNotice('Removed from OG. The files on your device are untouched.'))
                .catch(() => setActionNotice('Some tracks could not be removed.'))
                .finally(exitSelection);
            }}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 text-sm font-medium text-[var(--danger)] disabled:opacity-40"
          >
            <Trash2 size={15} aria-hidden="true" /> Remove
          </button>
          <button
            type="button"
            aria-label="Close selection"
            onClick={exitSelection}
            className="ml-auto grid size-11 place-items-center rounded-xl text-[var(--muted)] hover:bg-[var(--hover)]"
          >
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
      {selected && (
        <MediaItemDetail
          item={selected}
          kind="audio"
          onClose={() => setSelected(null)}
          onPlay={onPlay ? (item) => { setSelected(null); onPlay(item, audio); } : undefined}
          organizations={organizations}
          organizationError={itemSaveError}
          onOrganizationChange={(item, id, assigned) => void assignOrganization(item, id, assigned)}
          onDelete={() => { setDeleteTarget(selected); setSelected(null); }}
          onRename={() => { setRenameItem(selected); setSelected(null); }}
          onItemChange={(updated) => setSelected(updated)}
        />
      )}
      {actionItem && (
        <MediaActionsSheet
          item={actionItem}
          onClose={() => setActionItem(null)}
          onPlay={onPlay ? () => onPlay(actionItem, audio) : undefined}
          onDetails={() => selectItem(actionItem)}
          onRename={() => setRenameItem(actionItem)}
          onDelete={() => setDeleteTarget(actionItem)}
        />
      )}
      {renameItem && (
        <RenameDialog
          title="Rename track"
          initialValue={renameItem.title}
          hint="Changes the name inside OG. The audio file on your device keeps its own name."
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
      {deleteTarget && (
        <div className="fixed inset-0 z-[60] bg-[var(--scrim)]" role="presentation" onClick={cancelDelete}>
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-track-title"
            onClick={(event) => event.stopPropagation()}
            className="absolute inset-x-4 bottom-[calc(var(--safe-area-bottom)+16px)] mx-auto max-w-lg rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xl"
          >
            <h2 id="delete-track-title" className="text-lg font-semibold">
              {deleteMode === 'library' ? 'Remove this track?' : 'Delete this track?'}
            </h2>
            <p className="mt-2 text-sm text-[var(--muted)]">
              {deleteMode === 'device-media'
                ? 'Delete this track from the device? Android will ask you to confirm.'
                : deleteMode === 'device-file'
                  ? 'Delete this file from the device and remove it from OG?'
                  : 'Remove this track from OG? The original file stays where it is.'}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={cancelDelete} className="min-h-11 rounded-lg border border-[var(--border)] px-4 text-sm">
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => {
                  const target = deleteTarget;
                  if (!target) return;
                  const mode = deletionModeFor(target);
                  setDeleting(true);
                  void (async () => {
                    if (mode === 'device-media' && target.sourcePath) {
                      const result = await deviceScanner.requestMediaDelete({ uris: [target.sourcePath] });
                      if (!result.deleted) {
                        setActionNotice('Deletion canceled.');
                        return;
                      }
                    } else if (mode === 'device-file' && target.sourcePath) {
                      const deleted = await deviceScanner.deleteFile(target.sourcePath);
                      if (!deleted) {
                        setActionNotice('The file could not be deleted.');
                        return;
                      }
                    }
                    await useLibraryStore.getState().removeItem(target.id);
                    setSelected((current) => (current?.id === target.id ? null : current));
                    setActionNotice(mode === 'library' ? 'Removed from OG.' : 'Track deleted.');
                  })()
                    .catch((cause: unknown) =>
                      setActionNotice(cause instanceof Error ? cause.message : 'The track could not be deleted.'),
                    )
                    .finally(() => {
                      setDeleting(false);
                      setDeleteTarget(null);
                    });
                }}
                className="min-h-11 rounded-lg bg-[var(--danger)] px-4 text-sm font-semibold text-white disabled:opacity-60"
              >
                {deleting
                  ? (deleteMode === 'library' ? 'Removing…' : 'Deleting…')
                  : (deleteMode === 'library' ? 'Remove' : 'Delete')}
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
