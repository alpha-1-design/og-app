import { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Gauge,
  ListMusic,
  Moon,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  X,
} from 'lucide-react';
import { usePlayerStore } from '../../store/usePlayerStore';
import { useLibraryStore } from '../../store/useLibraryStore';
import { MediaArtwork } from '../../modules/media/MediaArtwork';
import { AudioBars } from './AudioBars';
import { Music2 } from 'lucide-react';
import { activeLyricLine, parseLyrics, type LyricLine } from '../../services/lyrics';
import { getPlatform } from '../../platform/runtime';
import { mediaPlayer, type MediaTrackInfo } from '../../platform/capacitor/mediaPlayer';

const SLEEP_OPTIONS = [15, 30, 45, 60];

function formatClock(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, '0')}`;
}

export function PlayerSurface() {
  const current = usePlayerStore((state) => state.current);
  const isPlaying = usePlayerStore((state) => state.isPlaying);
  const positionMs = usePlayerStore((state) => state.positionMs);
  const durationMs = usePlayerStore((state) => state.durationMs);
  const speed = usePlayerStore((state) => state.speed);
  const shuffle = usePlayerStore((state) => state.shuffle);
  const repeat = usePlayerStore((state) => state.repeat);
  const sleepAt = usePlayerStore((state) => state.sleepAt);
  const expanded = usePlayerStore((state) => state.expanded);

  const toggle = usePlayerStore((state) => state.toggle);
  const next = usePlayerStore((state) => state.next);
  const previous = usePlayerStore((state) => state.previous);
  const seekTo = usePlayerStore((state) => state.seekTo);
  const cycleSpeed = usePlayerStore((state) => state.cycleSpeed);
  const setRepeat = usePlayerStore((state) => state.setRepeat);
  const toggleShuffle = usePlayerStore((state) => state.toggleShuffle);
  const setSleep = usePlayerStore((state) => state.setSleep);
  const setExpanded = usePlayerStore((state) => state.setExpanded);
  const close = usePlayerStore((state) => state.close);
  const currentItem = useLibraryStore((state) =>
    state.items.find((item) => item.id === current?.id),
  );

  const [, forceTick] = useState(0);
  const [lyrics, setLyrics] = useState<LyricLine[] | null>(null);
  const [lyricsOpen, setLyricsOpen] = useState(false);
  const [tracks, setTracks] = useState<MediaTrackInfo[]>([]);
  const [tracksOpen, setTracksOpen] = useState(false);

  useEffect(() => {
    if (!sleepAt) return;
    const timer = window.setInterval(() => forceTick((value) => value + 1), 10_000);
    return () => window.clearInterval(timer);
  }, [sleepAt]);

  useEffect(() => {
    setLyrics(null);
    setLyricsOpen(false);
    setTracks([]);
    setTracksOpen(false);
  }, [current?.uri]);

  const refreshTracks = async () => {
    if (getPlatform().kind !== 'capacitor') return;
    try {
      setTracks(await mediaPlayer.listTracks());
    } catch {
      setTracks([]);
    }
  };

  const toggleTracks = () => {
    if (!tracksOpen) void refreshTracks();
    setTracksOpen((open) => !open);
  };

  const loadLyrics = async () => {
    if (lyrics !== null || !current) return;
    if (getPlatform().kind !== 'capacitor') {
      setLyrics([]);
      return;
    }
    const lrcPath = current.uri.replace(/\.[a-z0-9]+$/i, '.lrc');
    try {
      const bytes = await getPlatform().filesystem.readUriBytes(lrcPath);
      setLyrics(parseLyrics(new TextDecoder('utf-8', { fatal: false }).decode(bytes)));
    } catch {
      setLyrics([]);
    }
  };

  const toggleLyrics = () => {
    if (!lyricsOpen) void loadLyrics();
    setLyricsOpen((open) => !open);
  };

  const sleepLabel = useMemo(() => {
    if (!sleepAt) return null;
    const remaining = Math.max(0, Math.ceil((sleepAt - Date.now()) / 60_000));
    return `${remaining}m`;
  }, [sleepAt]);

  if (!current) return null;

  const progress = durationMs > 0 ? (positionMs / durationMs) * 100 : 0;

  return (
    <>
      <div className="relative z-30 shrink-0 border-t border-[var(--border)] bg-[var(--surface)]">
        <div className="h-0.5 w-full bg-[var(--surface-2)]">
          <div className="h-full bg-[var(--accent)] transition-[width] duration-300 ease-out" style={{ width: `${progress}%` }} />
        </div>
        <div className="flex items-center gap-3 px-2 py-2">
          <button
            type="button"
            onClick={() => setExpanded(true)}
            aria-label={`Open now playing: ${current.title}`}
            className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-xl px-1 text-left hover:bg-[var(--hover)]"
          >
            <span className="size-10 shrink-0 overflow-hidden rounded-lg">
              {currentItem ? (
                <MediaArtwork item={currentItem} />
              ) : (
                <span className="grid h-full w-full place-items-center bg-[var(--surface-2)] text-[var(--accent-music)]">
                  <Music2 size={16} aria-hidden="true" />
                </span>
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2">
                <span className="min-w-0 truncate text-sm font-medium">{current.title}</span>
                <AudioBars playing={isPlaying} className="text-[var(--accent-music)]" />
              </span>
              {current.artist && <span className="block truncate text-xs text-[var(--muted)]">{current.artist}</span>}
            </span>
          </button>
          <div className="ml-auto flex items-center gap-1">
            <button type="button" aria-label="Previous" onClick={previous} className="flex h-11 w-11 items-center justify-center rounded-lg hover:bg-[var(--hover)]">
              <SkipBack size={18} />
            </button>
            <button
              type="button"
              aria-label={isPlaying ? 'Pause' : 'Play'}
              onClick={toggle}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--accent)] text-white"
            >
              {isPlaying ? <Pause size={18} /> : <Play size={18} />}
            </button>
            <button type="button" aria-label="Next" onClick={next} className="flex h-11 w-11 items-center justify-center rounded-lg hover:bg-[var(--hover)]">
              <SkipForward size={18} />
            </button>
            <button
              type="button"
              aria-label="Close player"
              onClick={close}
              className="flex h-11 w-11 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--hover)]"
            >
              <X size={18} />
            </button>
          </div>
        </div>
      </div>

      {expanded && (
        <div className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-[var(--bg)]">
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[60%] overflow-hidden">
            {currentItem && <div className="size-full scale-125 opacity-30 blur-3xl"><MediaArtwork item={currentItem} /></div>}
            <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[var(--bg)]/70 to-[var(--bg)]" />
          </div>
          <header className="flex h-14 flex-none items-center gap-2 px-3">
            <button
              type="button"
              aria-label="Collapse player"
              onClick={() => setExpanded(false)}
              className="flex h-10 w-10 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--hover)]"
            >
              <ChevronDown size={18} />
            </button>
            <span className="text-sm font-semibold">Now playing</span>
            {sleepLabel && (
              <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-[var(--surface-2)] px-2.5 py-1 text-xs text-[var(--muted)]">
                <Moon size={12} /> {sleepLabel}
              </span>
            )}
          </header>

          <div className="flex min-h-0 flex-1 flex-col items-center gap-5 overflow-y-auto px-6 pb-8 pt-2">
            <div className="mt-2 size-56 overflow-hidden rounded-2xl shadow-xl sm:size-64">
              {currentItem ? (
                <MediaArtwork item={currentItem} />
              ) : (
                <div className="grid h-full w-full place-items-center bg-gradient-to-br from-[var(--accent-soft)] to-[var(--surface-2)] text-[var(--accent-music)]">
                  <Music2 size={48} strokeWidth={1.2} aria-hidden="true" />
                </div>
              )}
            </div>
            <div className="w-full text-center">
              <h2 className="truncate text-xl font-semibold">{current.title}</h2>
              <p className="mt-1 flex items-center justify-center gap-2 text-sm text-[var(--muted)]">
                <AudioBars playing={isPlaying} size="md" className="text-[var(--accent-music)]" />
                <span className="truncate">{current.artist || 'Unknown artist'}</span>
              </p>
            </div>

            <div className="w-full max-w-md">
              <input
                type="range"
                min={0}
                max={Math.max(1, durationMs)}
                value={Math.min(positionMs, durationMs)}
                onChange={(event) => void seekTo(Number(event.target.value))}
                aria-label="Seek"
                className="w-full accent-[var(--accent)]"
              />
              <div className="mt-1 flex justify-between text-xs tabular-nums text-[var(--muted)]">
                <span>{formatClock(positionMs)}</span>
                <span>−{formatClock(Math.max(0, durationMs - positionMs))}</span>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button type="button" aria-label="Back 15 seconds" onClick={() => void seekTo(positionMs - 15_000)} className="flex h-12 w-12 items-center justify-center rounded-full hover:bg-[var(--hover)]">
                <span className="text-xs font-semibold">−15</span>
              </button>
              <button
                type="button"
                aria-label={isPlaying ? 'Pause' : 'Play'}
                onClick={toggle}
                className="flex size-16 items-center justify-center rounded-full bg-[var(--accent)] text-white"
              >
                {isPlaying ? <Pause size={26} /> : <Play size={26} />}
              </button>
              <button type="button" aria-label="Forward 15 seconds" onClick={() => void seekTo(positionMs + 15_000)} className="flex h-12 w-12 items-center justify-center rounded-full hover:bg-[var(--hover)]">
                <span className="text-xs font-semibold">+15</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleShuffle}
                aria-pressed={shuffle}
                className={`flex h-10 items-center gap-1.5 rounded-lg border px-3 text-xs transition-colors ${shuffle ? 'border-[var(--accent-ink)] bg-[var(--accent-soft)] font-medium text-[var(--accent-ink)]' : 'border-[var(--border)] text-[var(--muted)] hover:bg-[var(--hover)]'}`}
              >
                <Shuffle size={14} /> {shuffle ? 'Shuffling' : 'Shuffle'}
              </button>
              <button
                type="button"
                onClick={() => setRepeat(repeat === 'off' ? 'all' : repeat === 'all' ? 'one' : 'off')}
                aria-label={`Repeat ${repeat}`}
                className={`flex h-10 w-10 items-center justify-center rounded-lg border transition-colors ${repeat === 'off' ? 'border-[var(--border)] text-[var(--muted)] hover:bg-[var(--hover)]' : 'border-[var(--accent-ink)] bg-[var(--accent-soft)] text-[var(--accent-ink)]'}`}
              >
                {repeat === 'one' ? <Repeat1 size={15} /> : <Repeat size={15} />}
              </button>
              <button
                type="button"
                onClick={() => void cycleSpeed()}
                className="flex h-10 items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 text-xs text-[var(--muted)]"
              >
                <Gauge size={14} /> {speed}x
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2">
              <Moon size={14} className="text-[var(--muted)]" />
              {SLEEP_OPTIONS.map((minutes) => (
                <button
                  key={minutes}
                  type="button"
                  onClick={() => setSleep(minutes)}
                  className="rounded-full border border-[var(--border)] px-3 py-1.5 text-xs text-[var(--muted)] hover:bg-[var(--hover)]"
                >
                  {minutes}m
                </button>
              ))}
              {sleepAt && (
                <button type="button" onClick={() => setSleep(null)} className="rounded-full border border-[var(--danger)] px-3 py-1.5 text-xs text-[var(--danger)]">
                  Cancel sleep
                </button>
              )}
            </div>

                        <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleLyrics}
                aria-pressed={lyricsOpen}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 text-xs hover:bg-[var(--hover)]"
              >
                Lyrics{lyrics !== null && lyrics.length > 0 ? ` (${lyrics.length})` : ''}
              </button>
              <button
                type="button"
                onClick={toggleTracks}
                aria-pressed={tracksOpen}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 text-xs hover:bg-[var(--hover)]"
              >
                Tracks{tracks.length > 0 ? ` (${tracks.length})` : ''}
              </button>
            </div>

            {tracksOpen && (
              <div className="max-h-40 w-full max-w-md overflow-y-auto rounded-xl border border-[var(--border)] p-3">
                {tracks.length === 0 ? (
                  <p className="text-xs text-[var(--muted)]">No selectable audio or subtitle tracks in this file.</p>
                ) : (
                  tracks.map((track) => (
                    <button
                      key={`${track.groupId}-${track.trackIndex}`}
                      type="button"
                      onClick={() => void mediaPlayer.selectTrack(track.type, track.groupId, track.trackIndex).then(refreshTracks)}
                      className={`block w-full truncate py-1 text-left text-sm ${track.selected ? 'font-semibold text-[var(--accent-ink)]' : 'text-[var(--muted)]'}`}
                    >
                      {track.selected ? '●' : '○'} {track.label}
                    </button>
                  ))
                )}
              </div>
            )}

            {lyricsOpen && (
              <div className="max-h-56 w-full max-w-md overflow-y-auto rounded-xl border border-[var(--border)] p-3">
                {lyrics === null ? (
                  <p className="text-xs text-[var(--muted)]">Loading…</p>
                ) : lyrics.length === 0 ? (
                  <p className="text-xs text-[var(--muted)]">No sidecar .lrc file found next to this track.</p>
                ) : (
                  lyrics.map((line, index) => (
                    <p
                      key={`${line.atMs}-${index}`}
                      className={`py-0.5 text-sm ${index === activeLyricLine(lyrics, positionMs) ? 'font-semibold text-[var(--accent-ink)]' : 'text-[var(--muted)]'}`}
                    >
                      {line.text}
                    </p>
                  ))
                )}
              </div>
            )}

            <QueueSheet />
          </div>
        </div>
      )}
    </>
  );
}

function QueueSheet() {
  const queue = usePlayerStore((state) => state.queue);
  const current = usePlayerStore((state) => state.current);
  const play = usePlayerStore((state) => state.play);
  const removeFromQueue = usePlayerStore((state) => state.removeFromQueue);
  const moveInQueue = usePlayerStore((state) => state.moveInQueue);
  const [open, setOpen] = useState(false);

  return (
    <div className="w-full max-w-md">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--border)] px-3 text-xs hover:bg-[var(--hover)]"
      >
        <ListMusic size={14} /> Up Next ({queue.length})
      </button>
      {open && (
        <ul className="mt-3 space-y-1">
          {queue.length === 0 && <li className="text-xs text-[var(--muted)]">The queue is empty.</li>}
          {queue.map((entry, index) => (
            <li
              key={`${entry.id}-${index}`}
              className={`flex items-center gap-2 rounded-lg border px-2 py-2 ${entry.id === current?.id ? 'border-[var(--accent)] bg-[var(--accent-soft)]' : 'border-[var(--border)]'}`}
            >
              <button type="button" onClick={() => play(entry)} className="min-h-9 min-w-9 flex-1 truncate text-left text-xs">
                {entry.title}
              </button>
              <button type="button" aria-label="Move up" onClick={() => moveInQueue(entry.id, -1)} className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-[var(--hover)]">
                <ChevronUp size={14} />
              </button>
              <button type="button" aria-label="Move down" onClick={() => moveInQueue(entry.id, 1)} className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-[var(--hover)]">
                <ChevronDown size={14} />
              </button>
              <button type="button" aria-label="Remove from queue" onClick={() => removeFromQueue(entry.id)} className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--hover)]">
                <X size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}