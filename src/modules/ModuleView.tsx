import { useCallback, useEffect, useState } from 'react';
import { MODULES } from '../config/appModules';
import { useOgStore } from '../store/useOgStore';
import { useLibraryStore } from '../store/useLibraryStore';
import { addDocumentFolder, onDiscoveredDownloads, scanDeviceLibrary } from '../services/deviceLibrary';
import { getPlatform } from '../platform/runtime';
import { attachPlaybackListeners, entryFrom, usePlayerStore } from '../store/usePlayerStore';
import type { OgItem } from '../types/OgItem';
import { NotesModule } from './notes';
import { createLibraryNotesDataSource } from './notes/libraryNotesDataSource';
import { FilesModule } from './files/FilesModule';
import { ProjectsModule } from './projects/ProjectsModule';
import { HomeModule } from './home/HomeModule';
import { MoviesModule } from './movies/MoviesModule';
import { MusicModule } from './music/MusicModule';
import { SearchModule } from './search/SearchModule';
import { SettingsModule } from './settings/SettingsModule';
import { VaultModule } from './vault/VaultModule';
import { VideoSurface } from '../components/player/VideoSurface';

function PlaybackErrorNotice({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  return (
    <div role="alert" aria-live="assertive" className="fixed left-4 right-4 bottom-[calc(var(--safe-area-bottom)+5.5rem)] z-[70] mx-auto flex max-w-xl items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--text)] shadow-xl">
      <p className="min-w-0 flex-1">{message}</p>
      <button type="button" onClick={onDismiss} className="min-h-11 shrink-0 rounded-lg px-3 font-medium text-[var(--accent-ink)] hover:bg-[var(--hover)]">
        Dismiss
      </button>
    </div>
  );
}

export function ModuleView({
  onOpenProfile,
  onOpenStickyNotes,
}: { onOpenProfile?: () => void; onOpenStickyNotes?: () => void } = {}) {
  const currentModule = useOgStore((s) => s.currentModule);
  const pendingItemId = useOgStore((s) => s.pendingItemId);
  const clearPendingItem = useOgStore((s) => s.clearPendingItem);
  const setModule = useOgStore((s) => s.setModule);
  const items = useLibraryStore((s) => s.items);
  const loading = useLibraryStore((s) => s.loading);
  const error = useLibraryStore((s) => s.error);
  const initialized = useLibraryStore((s) => s.initialized);
  const initialize = useLibraryStore((s) => s.initialize);
  const upsertItem = useLibraryStore((s) => s.upsertItem);
  const [notesDataSource] = useState(() => createLibraryNotesDataSource());
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [videoItem, setVideoItem] = useState<OgItem | null>(null);
  const [discoveredDownloads, setDiscoveredDownloads] = useState<OgItem[]>([]);
  const isAndroid = getPlatform().kind === 'capacitor';

  useEffect(() => onDiscoveredDownloads((downloadItems) => setDiscoveredDownloads((current) => [...downloadItems, ...current])), []);

  const playMedia = useCallback(async (item: OgItem, queueItems?: OgItem[]) => {
    const uri = item.sourcePath;
    if (!uri) {
      setPlaybackError('This file can’t be opened. Rescan your device and try again.');
      return;
    }
    if (item.kind === 'video' && !isAndroid) {
      if (!uri) {
        setPlaybackError('This video has no playable file path.');
        return;
      }
      setPlaybackError(null);
      setVideoItem(item);
      return;
    }

    setPlaybackError(null);
    const queue = (queueItems ?? items)
      .filter((candidate) => candidate.kind === item.kind && candidate.sourcePath)
      .map((candidate) => entryFrom(candidate));
    if (!queue.some((entry) => entry.id === item.id)) queue.unshift(entryFrom(item));
    await attachPlaybackListeners().catch(() => undefined);
    usePlayerStore.getState().play(entryFrom(item), queue, (item.progress?.pos ?? 0) * 1000);
  }, [items, isAndroid]);

  useEffect(() => {
    let lastSavedAt = 0;
    let lastRecordedId: string | null = null;
    return usePlayerStore.subscribe((state) => {
      const { current, positionMs, isPlaying } = state;
      if (!current) return;
      const now = Date.now();
      const found = useLibraryStore.getState().items.find((item) => item.id === current.id);
      if (!found) return;
      if (current.id !== lastRecordedId) {
        lastRecordedId = current.id;
        void upsertItem({
          ...found,
          metadata: {
            ...found.metadata,
            playCount: Number(found.metadata.playCount ?? 0) + 1,
            lastPlayedAt: now,
          },
        }).catch(() => undefined);
      }
      if (!isPlaying) return;
      if (now - lastSavedAt < 10_000) return;
      lastSavedAt = now;
      void upsertItem({
        ...found,
        progress: { pos: Math.floor(positionMs / 1000), updatedAt: now },
      }).catch(() => undefined);

    });
  }, [upsertItem]);

  useEffect(() => {
    if (currentModule === 'home' || currentModule === 'files' || currentModule === 'projects' || currentModule === 'music' || currentModule === 'movies' || currentModule === 'search' || currentModule === 'vault') {
      void initialize().catch(() => undefined);
    }
  }, [currentModule, initialize]);

  if (currentModule === 'notes') return (
    <NotesModule
      dataSource={notesDataSource}
      initialNoteId={pendingItemId ?? undefined}
      onItemOpened={clearPendingItem}
    />
  );
  if (currentModule === 'settings')
    return (
      <SettingsModule
        onOpenProfile={onOpenProfile}
        onOpenVault={() => setModule('vault')}
        onNavigate={setModule}
      />
    );
  if (currentModule === 'home' || currentModule === 'files' || currentModule === 'projects' || currentModule === 'music' || currentModule === 'movies' || currentModule === 'search' || currentModule === 'vault') {
    if (error && !initialized) {
      return (
        <section role="alert" className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
          <p>Could not load your library: {error}</p>
          <button type="button" onClick={() => void initialize().catch(() => undefined)}>
            Retry
          </button>
        </section>
      );
    }
    if (currentModule === 'files') {
      return (
        <FilesModule
          items={items}
          loading={loading}
          initialItemId={pendingItemId}
          onItemOpened={clearPendingItem}
          onScanDevice={getPlatform().kind === 'capacitor' ? scanDeviceLibrary : undefined}
          onAddDocumentFolder={getPlatform().kind === 'capacitor' ? addDocumentFolder : undefined}
          discoveredDownloads={discoveredDownloads}
          onDismissDownloads={() => setDiscoveredDownloads([])}
        />
      );
    }
    if (currentModule === 'projects') {
      return <ProjectsModule items={items} />;
    }
    if (currentModule === 'music') {
      return (
        <>
          <MusicModule
            items={items}
            loading={loading}
            initialItemId={pendingItemId}
            onItemOpened={clearPendingItem}
            error={error ?? undefined}
            onRetry={() => void initialize().catch(() => undefined)}
            onScanDevice={isAndroid ? scanDeviceLibrary : undefined}
            onPlay={(item, queueItems) => void playMedia(item, queueItems)}
            onUpdateItem={upsertItem}
          />
          {playbackError && <PlaybackErrorNotice message={playbackError} onDismiss={() => setPlaybackError(null)} />}
        </>
      );
    }
    if (currentModule === 'movies') {
      return (
        <>
          <MoviesModule
            items={items}
            loading={loading}
            initialItemId={pendingItemId}
            onItemOpened={clearPendingItem}
            error={error ?? undefined}
            onRetry={() => void initialize().catch(() => undefined)}
            onScanDevice={isAndroid ? scanDeviceLibrary : undefined}
            onPlay={(item) => void playMedia(item)}
          />
          {playbackError && <PlaybackErrorNotice message={playbackError} onDismiss={() => setPlaybackError(null)} />}
          {videoItem && (
            <VideoSurface
              item={videoItem}
              startPositionSeconds={videoItem.progress?.pos ?? 0}
              onClose={() => {
                setVideoItem(null);
                setPlaybackError(null);
              }}
            />
          )}
        </>
      );
    }
    if (currentModule === 'vault') {
      return <VaultModule items={items} loading={loading} upsertItem={upsertItem} />;
    }
    return currentModule === 'home'
      ? (
          <HomeModule
            items={items}
            loading={loading}
            onNavigate={setModule}
            onOpenStickyNotes={onOpenStickyNotes}
            onPlay={(item) => void playMedia(item)}
            onOpenItem={(module, itemId) => useOgStore.getState().openItem(module, itemId)}
          />
        )
      : (
          <SearchModule
            items={items}
            loading={loading}
            onOpen={(item) =>
              useOgStore.getState().openItem(
                item.kind === 'note' ? 'notes' : item.kind === 'audio' ? 'music' : item.kind === 'video' ? 'movies' : 'files',
                item.id,
              )
            }
          />
        );
  }

  const label = MODULES.find((module) => module.id === currentModule)?.label ?? currentModule;
  return (
    <section className="flex h-full items-center justify-center">
      <h1 className="text-lg font-semibold text-[var(--text)]">{label}</h1>
    </section>
  );
}
