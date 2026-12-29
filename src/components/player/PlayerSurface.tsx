import { useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent as ReactDragEvent, type PointerEvent as ReactPointerEvent } from 'react';
import {
  ChevronDown,
  ChevronUp,
  FastForward,
  Gauge,
  GripVertical,
  ListEnd,
  ListMusic,
  Mic2,
  Moon,
  Maximize2,
  MoreHorizontal,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Rewind,
  Search,
  Shuffle,
  SlidersHorizontal,
  SkipBack,
  SkipForward,
  X,
} from 'lucide-react';
import { clsx } from 'clsx';
import { usePlayerStore } from '../../store/usePlayerStore';
import { useLibraryStore } from '../../store/useLibraryStore';
import { MediaArtwork } from '../../modules/media/MediaArtwork';
import { Music2 } from 'lucide-react';
import {
  activeLyricLine,
  decodeLyricsBytes,
  looksLikeLrc,
  normalizePastedLyrics,
  parseLyrics,
  plainLyricLines,
  resolveLyrics,
  toLrc,
  usableLyricsText,
  type LyricLine,
} from '../../services/lyrics';
import { onlineLookupEnabled } from '../../store/useLookupStore';
import { describeEqualizer } from '../../services/equalizer';
import { useEqualizerStore } from '../../store/useEqualizerStore';
import { EqualizerSheet } from './EqualizerSheet';
import { LyricsSearchSheet } from './LyricsSearchSheet';
import { getPlatform } from '../../platform/runtime';
import { mediaPlayer, type MediaTrackInfo } from '../../platform/capacitor/mediaPlayer';
import { Sheet } from '../ui/Sheet';
import { useBackClose } from '../../services/backNavigation';
import { AudioBars } from './AudioBars';
import { LyricsStage } from './LyricsStage';
import { WaveformTimeline } from './WaveformTimeline';
import { artworkForItem } from '../../services/coverArt';
import { useAppearanceStore } from '../../store/useAppearanceStore';
import { fallbackPalette, paletteForArtwork, type ArtworkPalette } from '../../services/artworkPalette';
import { fallbackWaveform, loadWaveformResult } from '../../services/waveform';

const SLEEP_OPTIONS = [15, 30, 45, 60];

/** One press-and-hold on next/previous: nothing happens until the hold is committed, then it scrubs. */
interface ScrubSession {
  direction: 1 | -1;
  delta: number;
  active: boolean;
  startTimer: number;
  tickTimer: number;
}

/** How long next/previous must be held before it turns into seeking. */
const SCRUB_DELAY_MS = 420;
const SCRUB_TICK_MS = 220;

/** One finger on the expanded player's header, artwork or title. */
interface SheetGesture {
  pointerId: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  lastY: number;
  lastTime: number;
  velocity: number;
  axis: 'x' | 'y' | null;
}

/** Movement needed before a touch turns into a drag; until then taps still reach buttons. */
const SHEET_LOCK_PX = 6;
/** Dragging this far down always closes; a shorter drag closes if it was thrown. */
const SHEET_DISMISS_PX = 120;
const SHEET_FLING_PX = 28;
const SHEET_FLING_VELOCITY = 0.55;
const SHEET_DISMISS_MS = 340;

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function formatClock(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, '0')}`;
}

/** `insetBottom` keeps the mini bar clear of the gesture bar when no nav sits below it. */
export function PlayerSurface({ insetBottom = false }: { insetBottom?: boolean }) {
  const current = usePlayerStore((state) => state.current);
  const isPlaying = usePlayerStore((state) => state.isPlaying);
  const positionMs = usePlayerStore((state) => state.positionMs);
  const durationMs = usePlayerStore((state) => state.durationMs);
  const speed = usePlayerStore((state) => state.speed);
  const queueLength = usePlayerStore((state) => state.queue.length);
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
  const setSleepUntil = usePlayerStore((state) => state.setSleepUntil);
  const armSleepFade = usePlayerStore((state) => state.armSleepFade);
  const setExpanded = usePlayerStore((state) => state.setExpanded);
  const currentItem = useLibraryStore((state) =>
    state.items.find((item) => item.id === current?.id),
  );
  const coverStyle = useAppearanceStore((state) => state.coverStyle);
  const artworkUrl = useMemo(
    () => currentItem ? artworkForItem(currentItem, coverStyle) : null,
    [coverStyle, currentItem],
  );
  const paletteSeed = current?.id || current?.title || 'og-player';

  const [palette, setPalette] = useState<ArtworkPalette>(() => fallbackPalette(paletteSeed));
  const [bars, setBars] = useState<number[]>(() => fallbackWaveform(paletteSeed));
  const [waveEstimated, setWaveEstimated] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setPalette(fallbackPalette(paletteSeed));
    if (artworkUrl) {
      void paletteForArtwork(artworkUrl, paletteSeed).then((result) => {
        if (!cancelled) setPalette(result);
      });
    }
    return () => { cancelled = true; };
  }, [artworkUrl, paletteSeed]);

  useEffect(() => {
    let cancelled = false;
    setBars(fallbackWaveform(paletteSeed));
    setWaveEstimated(true);
    if (current?.uri) {
      void loadWaveformResult(current.uri, paletteSeed).then((result) => {
        if (!cancelled) {
          setBars(result.bars);
          setWaveEstimated(result.estimated);
        }
      });
    }
    return () => { cancelled = true; };
  }, [current?.uri, paletteSeed]);

  const [tick, forceTick] = useState(0);
  const [lyrics, setLyrics] = useState<LyricLine[] | null>(null);
  const [lyricsSynced, setLyricsSynced] = useState(false);
  // A per-track nudge for sheets whose timing is slightly off.
  const [lyricOffsetMs, setLyricOffsetMs] = useState(0);
  const [syncMode, setSyncMode] = useState(false);
  const [syncTimes, setSyncTimes] = useState<(number | null)[]>([]);
  const [syncCursor, setSyncCursor] = useState(0);
  const [lyricsOpen, setLyricsOpen] = useState(false);
  const [lyricsSearchOpen, setLyricsSearchOpen] = useState(false);
  const [equalizerOpen, setEqualizerOpen] = useState(false);
  const [lyricsStageOpen, setLyricsStageOpen] = useState(false);
  const equalizerLabel = useEqualizerStore((state) => describeEqualizer(state.settings));
  const loadEqualizer = useEqualizerStore((state) => state.load);
  const lyricsListRef = useRef<HTMLDivElement | null>(null);
  const [lyricsEditorOpen, setLyricsEditorOpen] = useState(false);
  const [lyricsDraft, setLyricsDraft] = useState('');
  const [tracks, setTracks] = useState<MediaTrackInfo[]>([]);
  const [tracksOpen, setTracksOpen] = useState(false);
  const [selectedVideoTrackKey, setSelectedVideoTrackKey] = useState<string | null>(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [dismissing, setDismissing] = useState(false);
  // The rise-in runs once per open; it is switched off afterwards so a drag
  // never re-triggers it.
  const [entering, setEntering] = useState(true);
  const sheetGesture = useRef<SheetGesture | null>(null);
  const playerSheetRef = useRef<HTMLDivElement>(null);
  const artworkSwipeRef = useRef<HTMLDivElement>(null);
  const titleSwipeRef = useRef<HTMLDivElement>(null);
  const sheetDragRafRef = useRef<number | null>(null);
  const dismissTimer = useRef(0);

  const [scrub, setScrub] = useState<{ direction: 1 | -1; delta: number } | null>(null);
  const scrubSession = useRef<ScrubSession | null>(null);
  const scrubFired = useRef(false);

  const endScrub = () => {
    const session = scrubSession.current;
    if (session) {
      window.clearTimeout(session.startTimer);
      window.clearInterval(session.tickTimer);
      scrubFired.current = scrubFired.current || session.active;
    }
    scrubSession.current = null;
    setScrub(null);
  };

  const beginScrub = (direction: 1 | -1) => {
    endScrub();
    scrubFired.current = false;
    const session: ScrubSession = { direction, delta: 0, active: false, startTimer: 0, tickTimer: 0 };
    scrubSession.current = session;
    session.startTimer = window.setTimeout(() => {
      if (scrubSession.current !== session) return;
      session.active = true;
      const tick = () => {
        const state = usePlayerStore.getState();
        if (!state.current || state.durationMs <= 0) return;
        // The longer it is held, the further each step reaches.
        const step = session.delta < 15_000 ? 5_000 : session.delta < 45_000 ? 10_000 : 15_000;
        const limit = Math.max(0, state.durationMs - 500);
        state.seekTo(Math.min(limit, Math.max(0, state.positionMs + direction * step)));
        session.delta += step;
        setScrub({ direction, delta: session.delta });
      };
      tick();
      session.tickTimer = window.setInterval(tick, SCRUB_TICK_MS);
    }, SCRUB_DELAY_MS);
  };

  useEffect(() => () => {
    const session = scrubSession.current;
    if (!session) return;
    window.clearTimeout(session.startTimer);
    window.clearInterval(session.tickTimer);
  }, []);

  useEffect(() => {
    if (!sleepAt) return;
    const timer = window.setInterval(() => forceTick((value) => value + 1), 10_000);
    return () => window.clearInterval(timer);
  }, [sleepAt]);

  // The engine owns the fade so it keeps working with the screen off. Pausing
  // clears it; pressing play again arms whatever time is left.
  useEffect(() => {
    if (!sleepAt || !isPlaying) {
      armSleepFade(0);
      return;
    }
    armSleepFade(Math.max(0, sleepAt - Date.now()));
  }, [armSleepFade, isPlaying, sleepAt]);

  useEffect(() => {
    setLyrics(null);
    setLyricsSynced(false);
    setLyricOffsetMs(0);
    setSyncMode(false);
    setSyncTimes([]);
    setSyncCursor(0);
    setLyricsOpen(false);
    setLyricsSearchOpen(false);
    setLyricsStageOpen(false);
    setLyricsEditorOpen(false);
    setLyricsDraft('');
    setTracks([]);
    setSelectedVideoTrackKey(null);
    setTracksOpen(false);
  }, [current?.uri]);

  const refreshTracks = async () => {
    if (getPlatform().kind !== 'capacitor') return;
    try {
      const nextTracks = await mediaPlayer.listTracks();
      setTracks(nextTracks);
      const selectedVideo = nextTracks.find((track) => track.type === 'video' && track.selected);
      setSelectedVideoTrackKey(selectedVideo ? `${selectedVideo.groupId}-${selectedVideo.trackIndex}` : null);
    } catch {
      setTracks([]);
      setSelectedVideoTrackKey(null);
    }
  };

  const loadLyrics = async () => {
    if (lyrics !== null || !current) return;
    // The track can change while embedded/online lookups are in flight.
    const requestedUri = current.uri;
    const item = useLibraryStore.getState().items.find((entry) => entry.id === current.id);
    const storedLyrics = typeof item?.metadata.lyrics === 'string' && item.metadata.lyrics.trim() ? item.metadata.lyrics : null;
    const onCapacitor = getPlatform().kind === 'capacitor';
    const resolved = await resolveLyrics({
      uri: requestedUri,
      title: current.title,
      artist: current.artist,
      durationMs: usePlayerStore.getState().durationMs,
      stored: storedLyrics,
      allowOnline: onlineLookupEnabled(),
      readEmbedded: onCapacitor ? () => mediaPlayer.readEmbeddedLyrics(requestedUri) : undefined,
      readSidecar: onCapacitor
        ? async () => {
            const lrcPath = requestedUri.replace(/\.[a-z0-9]+$/i, '.lrc');
            if (lrcPath === requestedUri) return null;
            const bytes = await getPlatform().filesystem.readUriBytes(lrcPath);
            // UTF-16 lyric files are common outside the US; decoding them as
            // UTF-8 is what produced the binary-looking text.
            return decodeLyricsBytes(bytes);
          }
        : undefined,
    });
    if (usePlayerStore.getState().current?.uri !== requestedUri) return;
    const timed = Boolean(resolved && looksLikeLrc(resolved.text));
    // Plain lyrics stay untimed: spreading them evenly across the track made
    // the panel run ahead through intros and instrumental pauses.
    setLyrics(resolved ? (timed ? parseLyrics(resolved.text) : plainLyricLines(resolved.text)) : []);
    setLyricsSynced(timed);
    const storedOffset = typeof item?.metadata.lyricsOffsetMs === 'number' && Number.isFinite(item.metadata.lyricsOffsetMs)
      ? Math.max(-5_000, Math.min(5_000, item.metadata.lyricsOffsetMs))
      : 0;
    setLyricOffsetMs(storedOffset);
    if (resolved && resolved.source !== 'stored' && item) {
      // Keep fetched and embedded lyrics on the item so the next play is offline.
      void useLibraryStore
        .getState()
        .upsertItem({ ...item, metadata: { ...item.metadata, lyrics: resolved.text } })
        .catch(() => undefined);
    }
  };

  const displayLyrics = useMemo(
    () => (lyrics ? lyrics.map((line) => ({ ...line, atMs: Math.max(0, line.atMs + lyricOffsetMs) })) : null),
    [lyricOffsetMs, lyrics],
  );

  const activeLine = displayLyrics && lyricsSynced ? activeLyricLine(displayLyrics, positionMs) : -1;
  // Plain sheets have no timestamps; walk them at the track's pace so the
  // panel still follows the song instead of standing still.
  const estimatedLine = displayLyrics && !lyricsSynced && displayLyrics.length > 0 && durationMs > 0
    ? Math.min(displayLyrics.length - 1, Math.floor((Math.max(0, positionMs) / durationMs) * displayLyrics.length))
    : -1;
  const followLine = lyricsSynced ? activeLine : estimatedLine;

  // Timed lyrics follow playback: keep the current line centred in the panel.
  useEffect(() => {
    if (followLine < 0 || syncMode || !lyricsListRef.current) return;
    const box = lyricsListRef.current;
    const node = box.querySelector<HTMLElement>(`[data-lyric-index="${followLine}"]`);
    if (!node) return;
    const boxRect = box.getBoundingClientRect();
    const nodeRect = node.getBoundingClientRect();
    const top = nodeRect.top - boxRect.top + box.scrollTop - box.clientHeight / 2 + nodeRect.height / 2;
    box.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  }, [followLine, syncMode]);

  const openLyrics = () => {
    setOptionsOpen(false);
    setTracksOpen(false);
    void loadLyrics();
    setLyricsOpen(true);
  };

  // Load the saved curve once so it applies to the very next track.
  useEffect(() => {
    void loadEqualizer();
  }, [loadEqualizer]);

  const applySearchedLyrics = (text: string, synced: boolean) => {
    if (!current) return;
    const clean = usableLyricsText(text);
    if (!clean) return;
    const timed = synced && looksLikeLrc(clean);
    setLyrics(timed ? parseLyrics(clean) : plainLyricLines(clean));
    setLyricsSynced(timed);
    setSyncMode(false);
    setSyncTimes([]);
    const item = useLibraryStore.getState().items.find((entry) => entry.id === current.id);
    if (item) {
      void useLibraryStore
        .getState()
        .upsertItem({ ...item, metadata: { ...item.metadata, lyrics: clean, lyricsSource: 'online' } })
        .catch(() => undefined);
    }
    setLyricsOpen(true);
  };

  /** Shifts a sheet whose lines run early or late, and remembers it for this track. */
  const nudgeLyrics = (deltaMs: number) => {
    const next = Math.max(-5_000, Math.min(5_000, lyricOffsetMs + deltaMs));
    setLyricOffsetMs(next);
    if (!current) return;
    const item = useLibraryStore.getState().items.find((entry) => entry.id === current.id);
    if (item) {
      void useLibraryStore
        .getState()
        .upsertItem({ ...item, metadata: { ...item.metadata, lyricsOffsetMs: next } })
        .catch(() => undefined);
    }
  };

  const openLyricsEditor = () => {
    const item = useLibraryStore.getState().items.find((entry) => entry.id === current?.id);
    setLyricsDraft(typeof item?.metadata.lyrics === 'string' ? item.metadata.lyrics : '');
    setLyricsEditorOpen(true);
  };

  /** Persists the user's own lyrics (LRC keeps timing; plain lines spread out). */
  const savePastedLyrics = () => {
    if (!current) return;
    const item = useLibraryStore.getState().items.find((entry) => entry.id === current.id);
    const lines = normalizePastedLyrics(lyricsDraft);
    setLyrics(lines ?? []);
    setLyricsSynced(Boolean(lines && looksLikeLrc(lyricsDraft)));
    setLyricOffsetMs(0);
    setSyncMode(false);
    setSyncTimes([]);
    if (item) {
      const metadata = { ...item.metadata };
      if (lines) metadata.lyrics = lyricsDraft.trim();
      else delete metadata.lyrics;
      void useLibraryStore.getState().upsertItem({ ...item, metadata }).catch(() => undefined);
    }
    setLyricsEditorOpen(false);
  };

  /** Tap each line when it is actually sung, so the real vocal entries win. */
  const startLyricSync = () => {
    if (!lyrics || lyrics.length === 0) return;
    setSyncTimes(Array.from({ length: lyrics.length }, () => null));
    setSyncCursor(0);
    setSyncMode(true);
  };

  const cancelLyricSync = () => {
    setSyncMode(false);
    setSyncTimes([]);
    setSyncCursor(0);
  };

  const markLyricSync = (index: number) => {
    if (!lyrics) return;
    const at = usePlayerStore.getState().positionMs;
    setSyncTimes((current) => {
      const next = [...current];
      next[index] = at;
      return next;
    });
    setSyncCursor(Math.min(lyrics.length, index + 1));
  };

  const saveLyricSync = () => {
    if (!lyrics || !current) return;
    const saved = lyrics
      .map((line, index) => ({ at: syncTimes[index], text: line.text }))
      .filter((entry): entry is { at: number; text: string } => typeof entry.at === 'number')
      .map((entry) => ({ atMs: entry.at, text: entry.text }))
      .sort((a, b) => a.atMs - b.atMs);
    if (saved.length === 0) return;
    setLyrics(saved);
    setLyricsSynced(true);
    cancelLyricSync();
    const item = useLibraryStore.getState().items.find((entry) => entry.id === current.id);
    if (item) {
      void useLibraryStore
        .getState()
        .upsertItem({ ...item, metadata: { ...item.metadata, lyrics: toLrc(saved) } })
        .catch(() => undefined);
    }
  };

  const openTracks = () => {
    setOptionsOpen(false);
    setLyricsOpen(false);
    void refreshTracks();
    setTracksOpen(true);
  };

  useEffect(() => () => window.clearTimeout(dismissTimer.current), []);
  useEffect(() => {
    if (expanded) setEntering(true);
  }, [expanded]);

  const applySheetDrag = (x: number, y: number, axis: 'x' | 'y' | null) => {
    const sheet = playerSheetRef.current;
    if (sheet) {
      sheet.dataset.playerSheet = 'dragging';
      sheet.style.transition = 'none';
      sheet.style.willChange = 'transform';
      sheet.style.transform = `translate3d(0, ${y}px, 0)`;
      sheet.style.borderRadius = y > 0 ? `${Math.min(28, y * 0.22)}px` : '';
      sheet.style.boxShadow = y > 0 ? '0 -18px 50px -12px rgba(0, 0, 0, 0.45)' : '';
    }
    const swipeTransform = `translate3d(${x * 0.35}px, 0, 0) scale(${axis === 'x' ? 0.985 : 1})`;
    for (const node of [artworkSwipeRef.current, titleSwipeRef.current]) {
      if (!node) continue;
      node.style.transition = 'none';
      node.style.willChange = 'transform';
      node.style.transform = swipeTransform;
    }
  };

  const resetSheetDrag = (isDismissing = false) => {
    if (sheetDragRafRef.current !== null) {
      cancelAnimationFrame(sheetDragRafRef.current);
      sheetDragRafRef.current = null;
    }
    const sheet = playerSheetRef.current;
    if (sheet) {
      sheet.dataset.playerSheet = isDismissing ? 'dismissing' : 'resting';
      sheet.style.transition = `transform ${isDismissing ? SHEET_DISMISS_MS : 420}ms var(--ease-${isDismissing ? 'fast' : 'slow'}-effects), border-radius 420ms var(--ease-slow-effects), box-shadow 420ms var(--ease-slow-effects)`;
      sheet.style.transform = isDismissing ? 'translate3d(0, 105%, 0)' : 'translate3d(0, 0, 0)';
      sheet.style.borderRadius = isDismissing ? '28px' : '';
      sheet.style.boxShadow = isDismissing ? '0 -18px 50px -12px rgba(0, 0, 0, 0.45)' : '';
      sheet.style.willChange = '';
    }
    for (const node of [artworkSwipeRef.current, titleSwipeRef.current]) {
      if (!node) continue;
      node.style.transition = 'transform 420ms var(--ease-slow-spatial)';
      node.style.transform = 'translate3d(0, 0, 0) scale(1)';
      node.style.willChange = '';
    }
  };

  useEffect(() => () => {
    if (sheetDragRafRef.current !== null) cancelAnimationFrame(sheetDragRafRef.current);
  }, []);

  /** Slides the sheet off the bottom; it continues from wherever a drag let go. */
  const dismissExpanded = () => {
    sheetGesture.current = null;
    setEntering(false);
    resetSheetDrag(true);
    window.clearTimeout(dismissTimer.current);
    if (prefersReducedMotion()) {
      setExpanded(false);
      return;
    }
    setDismissing(true);
    dismissTimer.current = window.setTimeout(() => {
      setExpanded(false);
      setDismissing(false);
    }, SHEET_DISMISS_MS);
  };
  // Registered before the inline panels below so Back closes those first.
  useBackClose(dismissExpanded, expanded);

  // These inline panels sit above the expanded player. Back closes the panel
  // first; the player itself is registered earlier in this component.
  useBackClose(() => setLyricsOpen(false), lyricsOpen);
  useBackClose(() => setTracksOpen(false), tracksOpen);

  // Recomputed on each `tick` interval so the countdown stays live.
  const remainingMs = sleepAt ? Math.max(0, sleepAt - Date.now()) : 0;
  const sleepLabel = sleepAt ? `${Math.ceil(remainingMs / 60_000)}m` : null;
  void tick;

  const canSwipe = repeat !== 'one';

  const beginSheetDrag = (event: ReactPointerEvent<HTMLElement>) => {
    if (sheetGesture.current || dismissing) return;
    setEntering(false);
    sheetGesture.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      x: 0,
      y: 0,
      lastY: event.clientY,
      lastTime: event.timeStamp,
      velocity: 0,
      axis: null,
    };
  };

  const moveSheetDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const gesture = sheetGesture.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const dx = event.clientX - gesture.startX;
    const dy = event.clientY - gesture.startY;
    if (!gesture.axis) {
      if (Math.abs(dx) < SHEET_LOCK_PX && Math.abs(dy) < SHEET_LOCK_PX) return;
      gesture.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    const elapsed = event.timeStamp - gesture.lastTime;
    if (elapsed > 0) {
      gesture.velocity = gesture.velocity * 0.6 + ((event.clientY - gesture.lastY) / elapsed) * 0.4;
    }
    gesture.lastY = event.clientY;
    gesture.lastTime = event.timeStamp;
    if (gesture.axis === 'y') {
      // Down is 1:1; up resists so the sheet never leaves a gap above it.
      gesture.y = dy > 0 ? dy : dy * 0.22;
      gesture.x = 0;
    } else {
      gesture.x = dx;
      gesture.y = 0;
    }
    if (sheetDragRafRef.current === null) {
      sheetDragRafRef.current = requestAnimationFrame(() => {
        sheetDragRafRef.current = null;
        const active = sheetGesture.current;
        if (active?.axis) applySheetDrag(active.x, active.y, active.axis);
      });
    }
  };

  const endSheetDrag = (event: ReactPointerEvent<HTMLElement>, cancelled: boolean) => {
    const gesture = sheetGesture.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    sheetGesture.current = null;
    const { x, y, axis, velocity } = gesture;
    if (cancelled) {
      resetSheetDrag(false);
      return;
    }
    if (axis === 'y') {
      if (y > SHEET_DISMISS_PX || (y > SHEET_FLING_PX && velocity > SHEET_FLING_VELOCITY)) {
        dismissExpanded();
        return;
      }
      resetSheetDrag(false);
      return;
    }
    resetSheetDrag(false);
    if (axis !== 'x' || !canSwipe) return;
    if (x < -70) next();
    else if (x > 70) previous();
  };

  const sheetHandlers = {
    onPointerDown: beginSheetDrag,
    onPointerMove: moveSheetDrag,
    onPointerUp: (event: ReactPointerEvent<HTMLElement>) => endSheetDrag(event, false),
    onPointerCancel: (event: ReactPointerEvent<HTMLElement>) => endSheetDrag(event, true),
    // Browsers start an HTML drag from an <img>, which cancels the pointer
    // stream half way through a downward swipe.
    onDragStart: (event: ReactDragEvent<HTMLElement>) => event.preventDefault(),
  };

  const sheetStyle: CSSProperties = {
    '--player-primary': palette.primary,
    '--player-glow': palette.glow,
    '--player-soft': palette.soft,
    '--ambient-a': palette.aura,
    '--ambient-b': palette.haze,
    '--ambient-c': palette.depth,
    '--ambient-base': 'var(--bg)',
    transform: dismissing ? 'translate3d(0, 105%, 0)' : 'translate3d(0, 0, 0)',
    borderRadius: dismissing ? '28px' : undefined,
    boxShadow: dismissing ? '0 -18px 50px -12px rgba(0, 0, 0, 0.45)' : undefined,
    transition: `transform ${dismissing ? SHEET_DISMISS_MS : 420}ms var(--ease-${dismissing ? 'fast' : 'slow'}-effects), border-radius 420ms var(--ease-slow-effects), box-shadow 420ms var(--ease-slow-effects)`,
  } as CSSProperties;

  if (!current) return null;

  const progress = durationMs > 0 ? (positionMs / durationMs) * 100 : 0;

  return (
    <>
      <div
        className={`relative z-30 shrink-0 px-3 ${insetBottom ? '' : 'pb-1.5'}`}
        style={insetBottom ? { paddingBottom: 'calc(var(--safe-area-bottom) + 10px)' } : undefined}
      >
        <div className="relative flex items-center gap-3 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 shadow-[0_10px_28px_-18px_rgba(0,0,0,0.45)]">
          <span aria-hidden="true" className="absolute inset-x-0 top-0 h-0.5 bg-[var(--surface-2)]">
            <span className="block h-full bg-[var(--accent)] transition-[width] duration-300 ease-out" style={{ width: `${progress}%` }} />
          </span>
          <button
            type="button"
            onClick={() => setExpanded(true)}
            aria-label={`Open now playing: ${current.title}`}
            className="flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-xl pl-0.5 pr-1 text-left"
          >
            <span className="size-11 shrink-0 overflow-hidden rounded-lg">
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
                <span className="min-w-0 truncate text-sm font-semibold">{current.title}</span>
                <AudioBars playing={isPlaying} className="hidden text-[var(--accent-music)] sm:inline-flex" />
              </span>
              {current.artist && <span className="block truncate text-xs text-[var(--muted)]">{current.artist}</span>}
            </span>
          </button>
          <button
            type="button"
            aria-label={isPlaying ? 'Pause' : 'Play'}
            onClick={toggle}
            className="grid size-11 shrink-0 place-items-center rounded-full og-glass-btn text-[var(--bg)] transition-transform active:scale-95"
          >
            {isPlaying ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
          </button>
          <button
            type="button"
            aria-label="Close player"
            onClick={() => usePlayerStore.getState().close()}
            className="grid size-11 shrink-0 place-items-center rounded-full text-[var(--muted)] hover:bg-[var(--hover)]"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      </div>

      {expanded && (
        <div
          ref={playerSheetRef}
          data-modal-sheet="true"
          data-player-sheet={dismissing ? 'dismissing' : 'resting'}
          className={clsx(
            'fixed inset-0 z-50 flex flex-col overflow-hidden bg-[var(--bg)] pl-[var(--safe-area-left)] pr-[var(--safe-area-right)]',
            !dismissing && entering && 'og-player-enter',
          )}
          onAnimationEnd={(event) => {
            if (event.animationName === 'og-player-enter') setEntering(false);
          }}
          style={sheetStyle}
        >
          <div aria-hidden="true" className="og-artwork-ambient" />
          {scrub && (
            <div
              role="status"
              aria-live="polite"
              data-scrub-hud="true"
              className="pointer-events-none absolute inset-x-0 top-[38%] z-20 flex justify-center px-6"
            >
              <div className="flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)]/90 px-4 py-2 text-sm font-semibold tabular-nums text-[var(--text)] shadow-xl backdrop-blur motion-safe:animate-[og-rise-in_200ms_ease-out]">
                {scrub.direction > 0 ? <FastForward size={16} aria-hidden="true" /> : <Rewind size={16} aria-hidden="true" />}
                <span>{scrub.direction > 0 ? 'Forward' : 'Rewind'} {Math.round(scrub.delta / 1000)}s</span>
              </div>
            </div>
          )}
          {artworkUrl && (
            <img
              src={artworkUrl}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute object-cover"
              style={{
                zIndex: -9,
                inset: '-25%',
                width: '150%',
                height: '150%',
                opacity: 0.38,
                filter: 'blur(52px) saturate(1.25)',
                transform: 'translateZ(0)',
                willChange: 'transform',
              }}
            />
          )}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              zIndex: -8,
              background: 'linear-gradient(180deg, color-mix(in srgb, var(--bg) 6%, transparent) 0%, color-mix(in srgb, var(--bg) 34%, transparent) 46%, var(--bg) 100%)',
            }}
          />

          <div className="flex-none px-3 pt-[calc(var(--safe-area-top)+6px)]" {...sheetHandlers} style={{ touchAction: 'none' }}>
            <span aria-hidden="true" className="mx-auto mb-1 h-1 w-9 rounded-full bg-[var(--text)] opacity-20" />
            <header className="flex items-center gap-2 pb-1">
            <button
              type="button"
              aria-label="Collapse player"
              onClick={dismissExpanded}
              className="grid size-11 place-items-center rounded-full text-[var(--text-2)] hover:bg-[var(--hover)]"
            >
              <ChevronDown size={22} />
            </button>
            <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--muted)]">Now playing</span>
            {sleepLabel && (
              <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-[var(--surface-2)] px-2.5 py-1 text-xs text-[var(--muted)]">
                <Moon size={12} /> {sleepLabel}
              </span>
            )}
            <button
              type="button"
              aria-label="Player options"
              onClick={() => setOptionsOpen(true)}
              className={clsx('grid size-11 place-items-center rounded-full text-[var(--text-2)] hover:bg-[var(--hover)]', !sleepLabel && 'ml-auto')}
            >
              <MoreHorizontal size={22} />
            </button>
            </header>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-[calc(var(--safe-area-bottom)+22px)]">
            <div className="mx-auto flex min-h-full w-full max-w-md flex-col items-center justify-between gap-4 py-2">
              <div className="flex w-full flex-col items-center gap-5">
              <div
                ref={artworkSwipeRef}
                role="group"
                aria-label={canSwipe
                  ? 'Album artwork. Swipe left or right to change track, drag down to close the player.'
                  : 'Album artwork. Drag down to close the player.'}
                {...sheetHandlers}
                style={{
                  transform: 'translate3d(0, 0, 0) scale(1)',
                  transition: 'transform 420ms var(--ease-slow-spatial)',
                  touchAction: 'none',
                  boxShadow: `0 36px 70px -32px rgba(0, 0, 0, 0.6), 0 18px 60px -28px ${palette.glow}`,
                }}
                className="relative aspect-square w-[min(84vw,340px)] cursor-grab select-none overflow-hidden rounded-[26px] shadow-[0_36px_70px_-32px_rgba(0,0,0,0.6)] ring-1 ring-black/5 active:cursor-grabbing [&_img]:pointer-events-none [&_img]:select-none"
              >
                {currentItem ? (
                  <MediaArtwork item={currentItem} />
                ) : (
                  <div className="grid h-full w-full place-items-center bg-gradient-to-br from-[var(--accent-soft)] to-[var(--surface-2)] text-[var(--accent-music)]">
                    <Music2 size={60} strokeWidth={1.1} aria-hidden="true" />
                  </div>
                )}
              </div>

              <div
                ref={titleSwipeRef}
                className="w-full cursor-grab select-none text-center active:cursor-grabbing"
                {...sheetHandlers}
                style={{
                  transform: 'translate3d(0, 0, 0) scale(1)',
                  transition: 'transform 420ms var(--ease-slow-spatial)',
                  touchAction: 'none',
                }}
              >
                <h2 className="line-clamp-2 text-[26px] font-semibold leading-tight tracking-[-0.02em]">{current.title}</h2>
                <p className="mt-1.5 flex min-w-0 items-center justify-center gap-2 text-sm text-[var(--muted)]">
                  <AudioBars playing={isPlaying} size="md" className="text-[var(--accent-music)]" />
                  {current.artist && <span className="min-w-0 truncate">{current.artist}</span>}
                </p>
              </div>

              </div>

              <div className="flex w-full flex-col items-center gap-5 pb-1">
              <div className="w-full">
                <div className="relative">
                  <WaveformTimeline
                    bars={bars}
                    positionMs={positionMs}
                    durationMs={durationMs}
                    color={palette.primary}
                    onSeek={seekTo}
                    estimated={waveEstimated}
                  />
                  <input
                    type="range"
                    min={0}
                    max={Math.max(1, durationMs)}
                    value={Math.min(positionMs, durationMs)}
                    onChange={(event) => void seekTo(Number(event.target.value))}
                    disabled={durationMs <= 0}
                    aria-label="Seek"
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                </div>
                <div className="flex justify-between font-mono text-[11px] tabular-nums text-[var(--muted)]">
                  <span>{formatClock(positionMs)}</span>
                  <span>−{formatClock(Math.max(0, durationMs - positionMs))}</span>
                </div>
              </div>

              <div className="flex w-full items-center justify-center gap-6">
                <button
                  type="button"
                  aria-label="Previous track"
                  title="Tap for the previous track. Hold to rewind."
                  onClick={() => {
                    if (scrubFired.current) {
                      scrubFired.current = false;
                      return;
                    }
                    previous();
                  }}
                  onPointerDown={() => beginScrub(-1)}
                  onPointerUp={endScrub}
                  onPointerCancel={endScrub}
                  onPointerLeave={endScrub}
                  onContextMenu={(event) => event.preventDefault()}
                  className="grid size-14 touch-none select-none place-items-center rounded-full text-[var(--text)] transition-transform active:scale-90 [-webkit-touch-callout:none]"
                >
                  <SkipBack size={30} fill="currentColor" />
                </button>
                <button
                  type="button"
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  onClick={toggle}
                  className="grid size-[74px] place-items-center rounded-full og-glass-btn text-[var(--bg)] shadow-[0_14px_30px_-12px_rgba(0,0,0,0.5)] transition-transform active:scale-95"
                >
                  {isPlaying ? <Pause size={30} fill="currentColor" /> : <Play size={30} fill="currentColor" className="ml-1" />}
                </button>
                <button
                  type="button"
                  aria-label="Next track"
                  title="Tap for the next track. Hold to fast-forward."
                  onClick={() => {
                    if (scrubFired.current) {
                      scrubFired.current = false;
                      return;
                    }
                    next();
                  }}
                  onPointerDown={() => beginScrub(1)}
                  onPointerUp={endScrub}
                  onPointerCancel={endScrub}
                  onPointerLeave={endScrub}
                  onContextMenu={(event) => event.preventDefault()}
                  className="grid size-14 touch-none select-none place-items-center rounded-full text-[var(--text)] transition-transform active:scale-90 [-webkit-touch-callout:none]"
                >
                  <SkipForward size={30} fill="currentColor" />
                </button>
              </div>

              <div className="flex w-full max-w-xs items-center justify-between pb-1">
                <button
                  type="button"
                  onClick={toggleShuffle}
                  aria-pressed={shuffle}
                  aria-label="Shuffle"
                  className={clsx(
                    'grid size-12 place-items-center rounded-full transition-colors',
                    shuffle ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)]' : 'text-[var(--muted)] hover:bg-[var(--hover)]',
                  )}
                >
                  <Shuffle size={18} />
                </button>
                <button
                  type="button"
                  onClick={() => setRepeat(repeat === 'off' ? 'all' : repeat === 'all' ? 'one' : 'off')}
                  aria-label={`Repeat ${repeat}`}
                  className={clsx(
                    'relative grid size-12 place-items-center rounded-full transition-colors',
                    repeat === 'off' ? 'text-[var(--muted)] hover:bg-[var(--hover)]' : 'bg-[var(--accent-soft)] text-[var(--accent-ink)]',
                  )}
                >
                  {repeat === 'one' ? <Repeat1 size={18} /> : <Repeat size={18} />}
                </button>
                <button
                  type="button"
                  onClick={() => setQueueOpen(true)}
                  aria-label="Open queue"
                  className="grid size-12 place-items-center rounded-full text-[var(--muted)] hover:bg-[var(--hover)]"
                >
                  <ListMusic size={18} />
                </button>
                <button
                  type="button"
                  onClick={() => setOptionsOpen(true)}
                  aria-label="More player options"
                  className="grid size-12 place-items-center rounded-full text-[var(--muted)] hover:bg-[var(--hover)]"
                >
                  <MoreHorizontal size={18} />
                </button>
              </div>

              {lyricsOpen && (
                <div className="w-full rounded-2xl border border-[var(--border)] bg-[var(--surface)]/80 p-4 backdrop-blur">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--muted)]">Lyrics</span>
                    <span className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Search lyrics online"
                        title="Search lyrics online"
                        onClick={() => setLyricsSearchOpen(true)}
                        className="grid size-11 place-items-center rounded-full text-[var(--muted)] hover:text-[var(--text)]"
                      >
                        <Search size={15} />
                      </button>
                      <button
                        type="button"
                        aria-label="Full-screen lyrics"
                        title="Full-screen lyrics"
                        onClick={() => {
                          void loadLyrics();
                          setLyricsStageOpen(true);
                        }}
                        className="grid size-11 place-items-center rounded-full text-[var(--muted)] hover:text-[var(--text)]"
                      >
                        <Maximize2 size={15} />
                      </button>
                      <button type="button" aria-label="Hide lyrics" onClick={() => setLyricsOpen(false)} className="grid size-11 place-items-center rounded-full text-[var(--muted)]">
                        <X size={14} />
                      </button>
                    </span>
                  </div>
                  {lyrics === null ? (
                    <p className="text-sm text-[var(--muted)]">Loading…</p>
                  ) : lyrics.length === 0 ? (
                    <>
                      <p className="text-sm text-[var(--muted)]">No lyrics found for this track.</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setLyricsSearchOpen(true)}
                          className="min-h-11 rounded-xl border border-[var(--border)] px-3 text-sm font-medium text-[var(--accent-ink)]"
                        >
                          Search lyrics online
                        </button>
                        <button
                          type="button"
                          onClick={openLyricsEditor}
                          className="min-h-11 rounded-xl border border-[var(--border)] px-3 text-sm font-medium text-[var(--muted)]"
                        >
                          Paste your own
                        </button>
                      </div>
                    </>
                  ) : syncMode ? (
                    <>
                      <p className="text-xs leading-relaxed text-[var(--muted)]">
                        Tap each line the moment it starts. Intro music and pauses are kept because every line gets the real playback time.
                      </p>
                      <button
                        type="button"
                        onClick={() => markLyricSync(Math.min(syncCursor, lyrics.length - 1))}
                        className="mt-2 min-h-11 w-full rounded-xl border border-[var(--accent)] bg-[var(--accent-soft)] px-3 text-sm font-semibold text-[var(--accent-ink)]"
                      >
                        Line {Math.min(syncCursor + 1, lyrics.length)} starts now · {formatClock(positionMs)}
                      </button>
                      <div className="mt-2 max-h-52 overflow-y-auto">
                        {lyrics.map((line, index) => {
                          const at = syncTimes[index];
                          return (
                            <button
                              key={`${index}-${line.text}`}
                              type="button"
                              onClick={() => markLyricSync(index)}
                              className={clsx(
                                'flex w-full items-start gap-2 py-1 text-left text-sm',
                                index === syncCursor ? 'font-semibold text-[var(--accent-ink)]' : 'text-[var(--muted)]',
                              )}
                            >
                              <span className="w-12 shrink-0 pt-0.5 font-mono text-[10px] tabular-nums">
                                {typeof at === 'number' ? formatClock(at) : index === syncCursor ? 'now' : '—'}
                              </span>
                              <span className="min-w-0 flex-1">{line.text || '♪'}</span>
                            </button>
                          );
                        })}
                      </div>
                      <div className="mt-2 flex items-center gap-2">
                        <button type="button" onClick={cancelLyricSync} className="min-h-9 text-left text-xs text-[var(--muted)] underline decoration-dotted">
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={!syncTimes.some((at) => typeof at === 'number')}
                          onClick={saveLyricSync}
                          className="ml-auto min-h-9 rounded-xl border border-[var(--border)] px-3 text-xs font-semibold disabled:opacity-40"
                        >
                          Save sync
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div
                        ref={lyricsListRef}
                        className="og-lyrics-panel max-h-56 overflow-y-auto rounded-xl px-2 py-3"
                      >
                        {(displayLyrics ?? []).map((line, index) => (
                          <p
                            key={`${line.atMs}-${index}`}
                            data-lyric-index={index}
                            className={clsx(
                              'py-0.5 text-sm transition-colors',
                              line.text
                                ? lyricsSynced && index === activeLine
                                  ? 'font-semibold text-[var(--accent-ink)]'
                                  : !lyricsSynced && index === estimatedLine
                                    ? 'font-medium text-[var(--text)]'
                                    : 'text-[var(--muted)]'
                                : 'py-2 text-center text-xs text-[var(--muted)]',
                            )}
                          >
                            {line.text || '♪ instrumental'}
                          </p>
                        ))}
                      </div>
                      {!lyricsSynced && displayLyrics && displayLyrics.length > 1 && durationMs > 0 && (
                        <p className="mt-2 text-[11px] text-[var(--muted-2)]">
                          This sheet has no timestamps, so the line is estimated from the track. Nudge timing below or sync the lines by hand.
                        </p>
                      )}
                      {lyricsSynced && (
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
                          <span>Timing</span>
                          <button
                            type="button"
                            onClick={() => nudgeLyrics(-500)}
                            aria-label="Show lyrics half a second earlier"
                            className="min-h-9 rounded-lg border border-[var(--border)] px-2 text-xs font-medium"
                          >
                            −0.5s
                          </button>
                          <span className="min-w-10 text-center font-mono tabular-nums">
                            {lyricOffsetMs > 0 ? '+' : ''}{(lyricOffsetMs / 1000).toFixed(1)}s
                          </span>
                          <button
                            type="button"
                            onClick={() => nudgeLyrics(500)}
                            aria-label="Show lyrics half a second later"
                            className="min-h-9 rounded-lg border border-[var(--border)] px-2 text-xs font-medium"
                          >
                            +0.5s
                          </button>
                          {lyricOffsetMs !== 0 && (
                            <button type="button" onClick={() => nudgeLyrics(-lyricOffsetMs)} className="min-h-9 text-xs underline decoration-dotted">
                              Reset
                            </button>
                          )}
                        </div>
                      )}
                      {!lyricsSynced && (
                        <p className="mt-2 text-xs leading-relaxed text-[var(--muted)]">
                          Plain lyrics — not timed to this recording. Sync them to follow playback.
                        </p>
                      )}
                      <div className="mt-1 flex flex-wrap items-center gap-3">
                        {!lyricsSynced && (
                          <button
                            type="button"
                            onClick={startLyricSync}
                            className="min-h-9 rounded-xl border border-[var(--accent)] px-3 text-xs font-semibold text-[var(--accent-ink)]"
                          >
                            Sync to playback
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={openLyricsEditor}
                          className="min-h-9 text-left text-xs text-[var(--muted)] underline decoration-dotted"
                        >
                          Edit or replace these lyrics
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}

              <LyricsStage
                open={lyricsStageOpen}
                onClose={() => setLyricsStageOpen(false)}
                title={current?.title ?? ''}
                artist={current?.artist ?? ''}
                lines={displayLyrics ?? []}
                synced={lyricsSynced}
                activeLine={activeLine}
                positionMs={positionMs}
                durationMs={durationMs}
                isPlaying={isPlaying}
                accent={palette.primary}
                glow={palette.glow}
                depth={palette.depth}
                onSeek={(ms) => seekTo(ms)}
                onTogglePlay={toggle}
                onEdit={() => {
                  setLyricsStageOpen(false);
                  openLyricsEditor();
                }}
              />

              {tracksOpen && (
                <div className="w-full rounded-2xl border border-[var(--border)] bg-[var(--surface)]/80 p-4 backdrop-blur">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--muted)]">Video quality, audio &amp; subtitles</span>
                    <button type="button" aria-label="Hide tracks" onClick={() => setTracksOpen(false)} className="grid size-11 place-items-center rounded-full text-[var(--muted)]">
                      <X size={14} />
                    </button>
                  </div>
                  {tracks.length === 0 ? (
                    <p className="text-sm text-[var(--muted)]">No alternate video quality, audio or subtitle tracks are available.</p>
                  ) : (
                    <>
                      {tracks.some((track) => track.type === 'video') && (
                        <button
                        type="button"
                          aria-pressed={selectedVideoTrackKey === null}
                          onClick={() => {
                            void mediaPlayer.clearTrackOverride('video').then(() => {
                              setSelectedVideoTrackKey(null);
                              return refreshTracks();
                            });
                          }}
                          className={clsx('block w-full truncate py-1.5 text-left text-sm', selectedVideoTrackKey === null ? 'font-semibold text-[var(--accent-ink)]' : 'text-[var(--muted)]')}
                        >
                          {selectedVideoTrackKey === null ? '●' : '○'} Auto · highest available quality
                        </button>
                      )}
                      {tracks.map((track) => {
                      const trackKey = `${track.groupId}-${track.trackIndex}`;
                      const selected = track.type === 'video' ? selectedVideoTrackKey === trackKey : track.selected;
                        return (
                          <button
                            key={trackKey}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => {
                              if (track.type === 'video') setSelectedVideoTrackKey(trackKey);
                              void mediaPlayer.selectTrack(track.type, track.groupId, track.trackIndex).then(refreshTracks);
                            }}
                            className={clsx(
                              'block w-full truncate py-1.5 text-left text-sm',
                              selected ? 'font-semibold text-[var(--accent-ink)]' : 'text-[var(--muted)]',
                            )}
                          >
                            {selected ? '●' : '○'} {track.type === 'video' ? 'Quality · ' : track.type === 'text' ? 'Subtitle · ' : 'Audio · '}{track.label}
                          </button>
                        );
                      })}
                    </>
                  )}
                </div>
              )}
              </div>
            </div>
          </div>
        </div>
      )}

      {optionsOpen && (
        <Sheet labelledBy="player-options-title" size="compact" onClose={() => setOptionsOpen(false)}>
          <div className="px-4 pb-3 pt-2">
            <h2 id="player-options-title" className="px-2 py-2 text-lg font-semibold">
              Playback
            </h2>
            <ul className="divide-y divide-[var(--border)]">
              <li>
                <button
                  type="button"
                  className="flex min-h-14 w-full items-center gap-4 px-2 text-left text-[15px]"
                  onClick={() => {
                    setOptionsOpen(false);
                    setQueueOpen(true);
                  }}
                >
                  <ListMusic size={20} className="shrink-0 text-[var(--muted)]" /> Up next
                  <span className="ml-auto text-sm text-[var(--muted)]">{queueLength}</span>
                </button>
              </li>
              <li>
                <button type="button" className="flex min-h-14 w-full items-center gap-4 px-2 text-left text-[15px]" onClick={openLyrics}>
                  <Mic2 size={20} className="shrink-0 text-[var(--muted)]" /> Lyrics
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="flex min-h-14 w-full items-center gap-4 px-2 text-left text-[15px]"
                  onClick={() => {
                    setOptionsOpen(false);
                    setEqualizerOpen(true);
                  }}
                >
                  <SlidersHorizontal size={20} className="shrink-0 text-[var(--muted)]" /> Equalizer
                  <span className="ml-auto text-sm text-[var(--muted)]">{equalizerLabel}</span>
                </button>
              </li>
              {currentItem?.kind === 'video' && (
                <li>
                  <button type="button" className="flex min-h-14 w-full items-center gap-4 px-2 text-left text-[15px]" onClick={openTracks}>
                    <ListEnd size={20} className="shrink-0 text-[var(--muted)]" /> Video quality, audio &amp; subtitles
                  </button>
                </li>
              )}
              <li>
                <button type="button" className="flex min-h-14 w-full items-center gap-4 px-2 text-left text-[15px]" onClick={() => void cycleSpeed()}>
                  <Gauge size={20} className="shrink-0 text-[var(--muted)]" /> Playback speed
                  <span className="ml-auto font-mono text-sm text-[var(--muted)]">{speed}×</span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="flex min-h-14 w-full items-center gap-4 px-2 text-left text-[15px] text-[var(--danger)]"
                  onClick={() => {
                    setOptionsOpen(false);
                    usePlayerStore.getState().close();
                  }}
                >
                  <X size={20} className="shrink-0" /> Close player
                </button>
              </li>
              <li className="py-3">
                <div className="flex items-center gap-4 px-2 text-[15px]">
                  <Moon size={20} className="shrink-0 text-[var(--muted)]" /> Sleep timer
                  {sleepLabel && <span className="ml-auto font-mono text-sm text-[var(--muted)]">{sleepLabel}</span>}
                </div>
                <div className="mt-2 flex flex-wrap gap-2 px-2">
                  {SLEEP_OPTIONS.map((minutes) => (
                    <button
                      key={minutes}
                      type="button"
                      onClick={() => setSleep(minutes)}
                      className="min-h-11 rounded-full border border-[var(--border)] px-3.5 text-sm text-[var(--text-2)] active:bg-[var(--hover)]"
                    >
                      {minutes}m
                    </button>
                  ))}
                  {current && durationMs > positionMs && (
                    <button
                      type="button"
                      onClick={() => setSleepUntil(Date.now() + Math.max(1_000, durationMs - positionMs))}
                      className="min-h-11 rounded-full border border-[var(--border)] px-3.5 text-sm text-[var(--text-2)] active:bg-[var(--hover)]"
                    >
                      End of track
                    </button>
                  )}
                  {sleepAt && (
                    <button type="button" onClick={() => setSleep(null)} className="min-h-11 rounded-full border border-[var(--danger)] px-3.5 text-sm text-[var(--danger)]">
                      Off
                    </button>
                  )}
                </div>
              </li>
            </ul>
          </div>
        </Sheet>
      )}

      {lyricsEditorOpen && (
        <Sheet labelledBy="lyrics-editor-title" size="compact" onClose={() => setLyricsEditorOpen(false)}>
          <div className="px-1 pb-2">
            <h2 id="lyrics-editor-title" className="text-lg font-semibold">
              {current?.title ? `Lyrics · ${current.title}` : 'Lyrics'}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
              Paste lyrics with [00:12.34] timestamps to keep them synced, or plain lines to spread them across the track.
            </p>
            <textarea
              value={lyricsDraft}
              onChange={(event) => setLyricsDraft(event.target.value)}
              rows={10}
              aria-label="Lyrics text"
              placeholder={'[00:12.34] First line\n[00:18.90] Second line'}
              className="mt-3 w-full resize-y rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3 font-mono text-sm leading-relaxed outline-none focus:border-[var(--accent)]"
            />
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={savePastedLyrics}
                disabled={!lyricsDraft.trim()}
                className="og-glass-btn min-h-11 rounded-xl px-4 text-sm font-semibold text-[var(--bg)] disabled:opacity-45"
              >
                Save lyrics
              </button>
              <button
                type="button"
                onClick={() => {
                  setLyricsDraft('');
                  const item = useLibraryStore.getState().items.find((entry) => entry.id === current?.id);
                  if (item) {
                    const metadata = { ...item.metadata };
                    delete metadata.lyrics;
                    void useLibraryStore.getState().upsertItem({ ...item, metadata }).catch(() => undefined);
                  }
                  setLyrics([]);
                  setLyricsEditorOpen(false);
                }}
                className="min-h-11 rounded-xl border border-[var(--border)] px-4 text-sm font-medium text-[var(--text-2)]"
              >
                Forget for this track
              </button>
              <button
                type="button"
                onClick={() => setLyricsEditorOpen(false)}
                className="ml-auto min-h-11 rounded-xl px-4 text-sm text-[var(--muted)]"
              >
                Cancel
              </button>
            </div>
          </div>
        </Sheet>
      )}

      {lyricsSearchOpen && (
        <LyricsSearchSheet
          title={current?.title ?? ''}
          artist={current?.artist ?? ''}
          onClose={() => setLyricsSearchOpen(false)}
          onApply={applySearchedLyrics}
        />
      )}
      {equalizerOpen && <EqualizerSheet onClose={() => setEqualizerOpen(false)} />}

      {queueOpen && <QueueSheet onClose={() => setQueueOpen(false)} />}
    </>
  );
}

function QueueSheet({ onClose }: { onClose: () => void }) {
  const queue = usePlayerStore((state) => state.queue);
  const current = usePlayerStore((state) => state.current);
  const items = useLibraryStore((state) => state.items);
  const play = usePlayerStore((state) => state.play);
  const removeFromQueue = usePlayerStore((state) => state.removeFromQueue);
  const moveInQueue = usePlayerStore((state) => state.moveInQueue);
  const moveToQueuePosition = usePlayerStore((state) => state.moveToQueuePosition);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const dragState = useRef<{ id: string; pointerId: number; originY: number; active: boolean } | null>(null);
  const shuffle = usePlayerStore((state) => state.shuffle);
  const repeat = usePlayerStore((state) => state.repeat);
  const toggleShuffle = usePlayerStore((state) => state.toggleShuffle);
  const setRepeat = usePlayerStore((state) => state.setRepeat);

  const currentEntry = current ? queue.find((entry) => entry.id === current.id) : undefined;
  const upcoming = queue.filter((entry) => entry.id !== current?.id);

  const finishQueueDrag = (pointerId?: number) => {
    if (pointerId !== undefined && dragState.current?.pointerId !== pointerId) return;
    dragState.current = null;
    setDragId(null);
    setDragOverId(null);
  };

  const startQueueDrag = (event: ReactPointerEvent<HTMLButtonElement>, entryId: string) => {
    if (entryId === current?.id) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragState.current = { id: entryId, pointerId: event.pointerId, originY: event.clientY, active: false };
    setDragId(entryId);
  };

  const moveQueueDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragState.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (!drag.active && Math.abs(event.clientY - drag.originY) < 4) return;
    drag.active = true;
    const target = document.elementFromPoint(event.clientX, event.clientY);
    const row = target instanceof Element ? target.closest<HTMLElement>('[data-queue-row]') : null;
    const targetId = row?.dataset.queueRow;
    if (!targetId || targetId === drag.id || targetId === current?.id) return;
    const state = usePlayerStore.getState();
    const from = state.queue.findIndex((entry) => entry.id === drag.id);
    const to = state.queue.findIndex((entry) => entry.id === targetId);
    if (from < 0 || to < 0 || from === to) return;
    moveToQueuePosition(drag.id, targetId);
    setDragOverId(targetId);
  };

  const renderRow = (entry: (typeof queue)[number], index: number) => {
    const item = items.find((candidate) => candidate.id === entry.id);
    const active = entry.id === current?.id;
    const dragging = dragId === entry.id;
    return (
      <li
        key={`${entry.id}-${index}`}
        data-queue-row={entry.id}
        aria-label={`${entry.title}${active ? ', now playing' : ''}${active ? '' : '. Drag the handle to reorder.'}`}
        className={clsx(
          'flex items-center gap-2 rounded-xl px-2 py-2 transition-[transform,box-shadow,opacity] duration-150',
          active && 'bg-[var(--accent-soft)]',
          dragging && 'z-10 scale-[1.02] opacity-90 shadow-lg ring-2 ring-[var(--accent-ink)]',
          dragOverId === entry.id && dragId !== entry.id && 'bg-[var(--accent-soft)]',
        )}
      >
        <button
          type="button"
          aria-label={`Drag ${entry.title} to reorder`}
          disabled={active}
          onPointerDown={(event) => startQueueDrag(event, entry.id)}
          onPointerMove={moveQueueDrag}
          onPointerUp={(event) => finishQueueDrag(event.pointerId)}
          onPointerCancel={(event) => finishQueueDrag(event.pointerId)}
          className={clsx(
            'grid size-11 shrink-0 touch-none place-items-center rounded-lg text-[var(--muted)]',
            active ? 'opacity-30' : 'cursor-grab active:cursor-grabbing hover:bg-[var(--hover)]',
          )}
        >
          <GripVertical aria-hidden="true" size={16} />
        </button>
        <button type="button" onClick={() => play(entry)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <span className="size-12 shrink-0 overflow-hidden rounded-lg">
            {item ? (
              <MediaArtwork item={item} />
            ) : (
              <span className="grid h-full w-full place-items-center bg-[var(--surface-2)] text-[var(--accent-music)]">
                <Music2 size={16} />
              </span>
            )}
          </span>
          <span className="min-w-0">
            <span className={clsx('block truncate text-[15px]', active ? 'font-semibold text-[var(--accent-ink)]' : 'font-medium')}>
              {entry.title}
            </span>
            {entry.artist && <span className="block truncate text-xs text-[var(--muted)]">{entry.artist}</span>}
          </span>
        </button>
        <div className="flex shrink-0 items-center">
          <button type="button" aria-label={`Move ${entry.title} up`} onClick={() => moveInQueue(entry.id, -1)} className="grid size-11 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--hover)]">
            <ChevronUp size={16} />
          </button>
          <button type="button" aria-label={`Move ${entry.title} down`} onClick={() => moveInQueue(entry.id, 1)} className="grid size-11 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--hover)]">
            <ChevronDown size={16} />
          </button>
          {current?.id !== entry.id && (
            <button type="button" aria-label={`Remove ${entry.title} from queue`} onClick={() => removeFromQueue(entry.id)} className="grid size-11 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--hover)]">
              <X size={16} />
            </button>
          )}
        </div>
      </li>
    );
  };

  return (
    <Sheet labelledBy="queue-title" onClose={onClose} size="screen">
      <div className="flex items-center justify-between px-4 pb-2 pt-3">
        <h2 id="queue-title" className="text-2xl font-semibold tracking-[-0.02em]">
          Queue
        </h2>
        <button type="button" aria-label="Close queue" onClick={onClose} className="grid size-11 place-items-center rounded-full text-[var(--muted)] hover:bg-[var(--hover)]">
          <X size={20} />
        </button>
      </div>
      <div className="px-2">
        {queue.length === 0 && <p className="px-3 py-6 text-sm text-[var(--muted)]">The queue is empty.</p>}
        {currentEntry && (
          <section aria-label="Now playing">
            <p className="px-3 pb-1 pt-2 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--muted)]">Now playing</p>
            <ul>{renderRow(currentEntry, queue.indexOf(currentEntry))}</ul>
          </section>
        )}
        {upcoming.length > 0 && (
          <section aria-label="Up next">
            <p className="px-3 pb-1 pt-3 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--muted)]">
              Up next · {upcoming.length}
            </p>
            <ul>
              {upcoming.map((entry) => renderRow(entry, queue.indexOf(entry)))}
            </ul>
          </section>
        )}
      </div>
      <div className="sticky bottom-0 mt-2 flex items-center justify-center gap-2 border-t border-[var(--border)] bg-[var(--surface)] px-4 py-3">
        <button
          type="button"
          onClick={toggleShuffle}
          aria-pressed={shuffle}
          className={clsx(
            'flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border text-sm font-medium',
            shuffle ? 'border-[var(--accent-ink)] bg-[var(--accent-soft)] text-[var(--accent-ink)]' : 'border-[var(--border)] text-[var(--muted)]',
          )}
        >
          <Shuffle size={16} /> Shuffle
        </button>
        <button
          type="button"
          onClick={() => setRepeat(repeat === 'off' ? 'all' : repeat === 'all' ? 'one' : 'off')}
          className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-[var(--border)] text-sm font-medium text-[var(--muted)]"
        >
          {repeat === 'one' ? <Repeat1 size={16} /> : <Repeat size={16} />}
          {repeat === 'off' ? 'Repeat' : repeat === 'all' ? 'Repeat all' : 'Repeat one'}
        </button>
      </div>
    </Sheet>
  );
}
