import { useEffect, useState } from 'react';
import { Check, ChevronRight, ListMusic, Plus, Trash2, X } from 'lucide-react';
import { clsx } from 'clsx';
import type { Playlist } from '../../types/Playlist';
import type { OgItem } from '../../types/OgItem';
import { describePlaylist, playlistNameError } from '../../services/playlists';
import { usePlaylistStore } from '../../store/usePlaylistStore';
import { Sheet } from '../ui/Sheet';

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

/** Browse, create and open playlists from the Music screen. */
export function PlaylistsSheet({
  activeId,
  onClose,
  onOpen,
  counts,
}: {
  activeId: string;
  onClose: () => void;
  onOpen: (playlist: Playlist) => void;
  counts: Map<string, number>;
}) {
  const playlists = usePlaylistStore((state) => state.playlists);
  const initialize = usePlaylistStore((state) => state.initialize);
  const create = usePlaylistStore((state) => state.create);
  const remove = usePlaylistStore((state) => state.remove);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  useEffect(() => {
    void initialize().catch(() => undefined);
  }, [initialize]);

  const submit = async () => {
    const problem = playlistNameError(name, playlists);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const playlist = await create(name);
      setName('');
      onOpen(playlist);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet labelledBy="playlists-title" size="full" onClose={onClose}>
      <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-4 sm:px-6">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Music</p>
          <h2 id="playlists-title" className="mt-0.5 text-xl font-semibold">Playlists</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">Your own track lists, kept on this device.</p>
        </div>
        <button type="button" aria-label="Close playlists" onClick={onClose} className="grid size-11 shrink-0 place-items-center rounded-xl text-[var(--muted)] hover:bg-[var(--hover)]">
          <X size={18} />
        </button>
      </div>

      <form
        className="flex gap-2 px-5 pb-3 sm:px-6"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <label className="flex min-h-12 min-w-0 flex-1 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3">
          <Plus size={16} aria-hidden="true" className="shrink-0 text-[var(--muted)]" />
          <span className="sr-only">New playlist name</span>
          <input
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="New playlist"
            maxLength={60}
            className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[var(--muted-2)]"
          />
        </label>
        <button
          type="submit"
          disabled={busy || !name.trim()}
          className="min-h-12 rounded-xl og-glass-btn px-4 text-sm font-semibold text-[var(--bg)] disabled:opacity-50"
        >
          Create
        </button>
      </form>
      {error && <p role="alert" className="mx-5 mb-2 rounded-xl bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)] sm:mx-6">{error}</p>}

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-6 sm:px-4">
        {playlists.length === 0 ? (
          <div className="grid place-items-center py-14 text-center">
            <ListMusic size={26} aria-hidden="true" className="text-[var(--muted-2)]" />
            <p className="mt-3 text-sm font-medium">No playlists yet</p>
            <p className="mt-1 max-w-xs text-xs text-[var(--muted)]">
              Name one above, then use a track’s menu → Add to playlist.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--surface)]">
            {playlists.map((playlist) => {
              const active = playlist.id === activeId;
              const count = counts.get(playlist.id) ?? playlist.itemIds.length;
              return (
                <li key={playlist.id} className="flex items-center gap-2 px-2 py-1.5">
                  <button
                    type="button"
                    onClick={() => onOpen(playlist)}
                    aria-current={active ? 'true' : undefined}
                    className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-xl px-2 text-left hover:bg-[var(--hover)]"
                  >
                    <span
                      aria-hidden="true"
                      className={clsx(
                        'grid size-10 shrink-0 place-items-center rounded-lg',
                        active ? 'bg-[var(--accent-music-soft)] text-[var(--accent-music)]' : 'bg-[var(--surface-2)] text-[var(--muted)]',
                      )}
                    >
                      <ListMusic size={17} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{playlist.name}</span>
                      <span className="block text-xs text-[var(--muted)]">
                        {count === playlist.itemIds.length ? describePlaylist(playlist) : `${count} of ${playlist.itemIds.length} tracks`}
                      </span>
                    </span>
                    {active ? <Check size={16} aria-hidden="true" className="text-[var(--accent-music)]" /> : <ChevronRight size={16} aria-hidden="true" className="text-[var(--muted-2)]" />}
                  </button>
                  {confirmId === playlist.id ? (
                    <span className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          void remove(playlist.id).then(() => setConfirmId(null)).catch(() => setError('The playlist could not be removed.'));
                        }}
                        className="min-h-11 rounded-lg bg-[var(--danger)] px-3 text-xs font-semibold text-white"
                      >
                        Delete
                      </button>
                      <button type="button" onClick={() => setConfirmId(null)} className="min-h-11 rounded-lg px-2 text-xs text-[var(--muted)]">
                        Keep
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      aria-label={`Delete playlist ${playlist.name}`}
                      onClick={() => setConfirmId(playlist.id)}
                      className="grid size-11 shrink-0 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Sheet>
  );
}

/** Choose a playlist for one track, with a create-and-add shortcut. */
export function AddToPlaylistSheet({
  item,
  onClose,
  onAdded,
}: {
  item: OgItem;
  onClose: () => void;
  onAdded: (playlist: Playlist) => void;
}) {
  const playlists = usePlaylistStore((state) => state.playlists);
  const initialize = usePlaylistStore((state) => state.initialize);
  const create = usePlaylistStore((state) => state.create);
  const addItems = usePlaylistStore((state) => state.addItems);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void initialize().catch(() => undefined);
  }, [initialize]);

  const add = async (playlist: Playlist) => {
    setBusy(true);
    setError(null);
    try {
      await addItems(playlist.id, [item.id]);
      onAdded(playlist);
      onClose();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  };

  const createAndAdd = async () => {
    const problem = playlistNameError(name, playlists);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const playlist = await create(name);
      await addItems(playlist.id, [item.id]);
      onAdded(playlist);
      onClose();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet labelledBy="add-to-playlist-title" size="compact" onClose={onClose}>
      <div className="px-4 pb-3 pt-2">
        <h2 id="add-to-playlist-title" className="px-2 py-2 text-lg font-semibold">Add to playlist</h2>
        <p className="truncate px-2 pb-2 text-sm text-[var(--muted)]">{item.title}</p>
        <form
          className="mb-2 flex gap-2 px-1"
          onSubmit={(event) => {
            event.preventDefault();
            void createAndAdd();
          }}
        >
          <label className="flex min-h-12 min-w-0 flex-1 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3">
            <Plus size={16} aria-hidden="true" className="shrink-0 text-[var(--muted)]" />
            <span className="sr-only">New playlist name</span>
            <input
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="New playlist with this track"
              maxLength={60}
              className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[var(--muted-2)]"
            />
          </label>
          <button
            type="submit"
            disabled={busy || !name.trim()}
            className="min-h-12 rounded-xl border border-[var(--border)] px-3 text-sm font-medium disabled:opacity-50"
          >
            Add
          </button>
        </form>
        {error && <p role="alert" className="mx-2 mb-2 rounded-xl bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]">{error}</p>}
        {playlists.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-[var(--muted)]">No playlists yet — name one above.</p>
        ) : (
          <ul className="max-h-[46vh] overflow-y-auto divide-y divide-[var(--border)]">
            {playlists.map((playlist) => {
              const includes = playlist.itemIds.includes(item.id);
              return (
                <li key={playlist.id}>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void add(playlist)}
                    className="flex min-h-14 w-full items-center gap-3 px-3 text-left hover:bg-[var(--hover)] disabled:opacity-60"
                  >
                    <ListMusic size={17} aria-hidden="true" className="shrink-0 text-[var(--muted)]" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{playlist.name}</span>
                      <span className="block text-xs text-[var(--muted)]">{describePlaylist(playlist)}</span>
                    </span>
                    {includes ? (
                      <span className="shrink-0 text-xs font-medium text-[var(--accent-ink)]">Already in</span>
                    ) : (
                      <Plus size={15} aria-hidden="true" className="shrink-0 text-[var(--muted-2)]" />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Sheet>
  );
}
