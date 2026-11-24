import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { ChevronDown, FastForward, Maximize2, Pause, PictureInPicture2, Play, Rewind, Sun, Volume2 } from 'lucide-react';
import { useBackClose } from '../../services/backNavigation';
import { useLibraryStore } from '../../store/useLibraryStore';
import type { OgItem } from '../../types/OgItem';

interface VideoSurfaceProps {
  item: OgItem;
  onClose: () => void;
  startPositionSeconds?: number;
}

function clock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export function VideoSurface({ item, onClose, startPositionSeconds = 0 }: VideoSurfaceProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const lastSaved = useRef(0);
  const counted = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [positionMs, setPositionMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);
  const [pip, setPip] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [brightness, setBrightness] = useState(1);
  const [hud, setHud] = useState<{ kind: 'seek' | 'brightness' | 'volume'; label: string; value: string } | null>(null);
  const gesture = useRef<{
    pointerId: number;
    x: number;
    y: number;
    startTime: number;
    startVolume: number;
    startBrightness: number;
    mode: 'seek' | 'brightness' | 'volume' | null;
    moved: boolean;
  } | null>(null);
  const suppressClick = useRef(false);
  const hudTimer = useRef<number | null>(null);
  useBackClose(onClose, true);

  useEffect(() => () => {
    if (hudTimer.current !== null) window.clearTimeout(hudTimer.current);
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !item.sourcePath) {
      setError('This video has no playable file path.');
      return;
    }

    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onTime = () => {
      const current = video.currentTime * 1000;
      setPositionMs(current);
      const now = Date.now();
      if (!counted.current && video.currentTime > 0.5) {
        counted.current = true;
        void useLibraryStore.getState().upsertItem({
          ...item,
          metadata: { ...item.metadata, playCount: Number(item.metadata.playCount ?? 0) + 1, lastPlayedAt: now },
        }).catch(() => undefined);
      }
      if (now - lastSaved.current > 10_000 && !video.paused) {
        lastSaved.current = now;
        void useLibraryStore.getState().upsertItem({
          ...item,
          progress: { pos: Math.floor(video.currentTime), updatedAt: now },
        }).catch(() => undefined);
      }
    };
    let restored = startPositionSeconds <= 0;
    const onMeta = () => {
      setDurationMs(Number.isFinite(video.duration) ? video.duration * 1000 : 0);
      if (!restored && Number.isFinite(video.duration)) {
        const duration = video.duration;
        // Avoid reopening at EOF, where the browser may refuse to start playback.
        video.currentTime = Math.min(startPositionSeconds, Math.max(0, duration - 1));
        restored = true;
        setPositionMs(video.currentTime * 1000);
      }
    };
    const onEnded = () => setPlaying(false);
    const onError = () => setError('This video could not be decoded on this device.');
    const onEnterPip = () => setPip(true);
    const onLeavePip = () => setPip(false);

    video.addEventListener('play', onPlay);
    video.addEventListener('pause', onPause);
    video.addEventListener('timeupdate', onTime);
    video.addEventListener('loadedmetadata', onMeta);
    video.addEventListener('durationchange', onMeta);
    video.addEventListener('ended', onEnded);
    video.addEventListener('error', onError);
    video.addEventListener('enterpictureinpicture', onEnterPip);
    video.addEventListener('leavepictureinpicture', onLeavePip);
    video.src = item.sourcePath;
    void video.play().catch(() => setPlaying(false));

    return () => {
      video.pause();
      video.removeEventListener('play', onPlay);
      video.removeEventListener('pause', onPause);
      video.removeEventListener('timeupdate', onTime);
      video.removeEventListener('loadedmetadata', onMeta);
      video.removeEventListener('durationchange', onMeta);
      video.removeEventListener('ended', onEnded);
      video.removeEventListener('error', onError);
      video.removeEventListener('enterpictureinpicture', onEnterPip);
      video.removeEventListener('leavepictureinpicture', onLeavePip);
    };
  }, [item, startPositionSeconds]);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) void video.play().catch(() => undefined);
    else video.pause();
  };

  const togglePip = async () => {
    const video = videoRef.current;
    if (!video) return;
    try {
      if (document.pictureInPictureElement === video) await document.exitPictureInPicture();
      else await video.requestPictureInPicture();
    } catch {
      setError('Picture in picture is not available for this video.');
    }
  };

  const toggleFullscreen = async () => {
    const root = videoRef.current?.parentElement;
    if (!root) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await root.requestFullscreen();
    } catch {
      setError('Fullscreen is not available here.');
    }
  };

  const showHud = (next: { kind: 'seek' | 'brightness' | 'volume'; label: string; value: string }) => {
    setHud(next);
    if (hudTimer.current !== null) window.clearTimeout(hudTimer.current);
    hudTimer.current = window.setTimeout(() => {
      setHud(null);
      hudTimer.current = null;
    }, 900);
  };

  const onGestureStart = (event: ReactPointerEvent<HTMLDivElement>) => {
    const video = videoRef.current;
    if (!video || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      startTime: video.currentTime,
      startVolume: video.volume,
      startBrightness: brightness,
      mode: null,
      moved: false,
    };
  };

  const onGestureMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const active = gesture.current;
    const video = videoRef.current;
    if (!active || !video || active.pointerId !== event.pointerId) return;
    const dx = event.clientX - active.x;
    const dy = event.clientY - active.y;
    if (!active.mode) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 12) return;
      active.mode = Math.abs(dx) > Math.abs(dy) * 1.2
        ? 'seek'
        : active.x < window.innerWidth / 2 ? 'brightness' : 'volume';
    }
    active.moved = true;
    if (active.mode === 'seek') {
      const width = Math.max(1, event.currentTarget.clientWidth);
      const duration = Number.isFinite(video.duration) ? video.duration : 0;
      const next = Math.min(Math.max(0, active.startTime - (dx / width) * duration), Math.max(0, duration - 0.1));
      video.currentTime = next;
      const delta = Math.round(next - active.startTime);
      showHud({
        kind: 'seek',
        label: delta >= 0 ? 'Forward' : 'Back',
        value: `${delta >= 0 ? '+' : ''}${clock(Math.abs(delta) * 1000)} · ${clock(next * 1000)}`,
      });
    } else if (active.mode === 'brightness') {
      const next = Math.min(1.25, Math.max(0.35, active.startBrightness - dy / 260));
      setBrightness(next);
      showHud({ kind: 'brightness', label: 'Brightness', value: `${Math.round((next / 1.25) * 100)}%` });
    } else {
      const next = Math.min(1, Math.max(0, active.startVolume - dy / 200));
      video.volume = next;
      showHud({ kind: 'volume', label: 'Volume', value: `${Math.round(next * 100)}%` });
    }
  };

  const onGestureEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    const active = gesture.current;
    if (!active || active.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (active.moved) {
      suppressClick.current = true;
      window.setTimeout(() => { suppressClick.current = false; }, 0);
    }
    gesture.current = null;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Now playing video: ${item.title}`}
      className="fixed inset-0 z-[65] flex h-[100dvh] flex-col bg-black text-white"
    >
      <div className="flex min-h-14 shrink-0 items-center gap-3 px-4 pt-[var(--safe-area-top)]">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close video"
          className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-white/10"
        >
          <ChevronDown aria-hidden="true" size={22} />
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold">{item.title}</h2>
          <p className="truncate text-xs text-white/60">Native-style player · landscape ready</p>
        </div>
        <button
          type="button"
          onClick={() => void togglePip()}
          disabled={!document.pictureInPictureEnabled}
          aria-label={pip ? 'Exit picture in picture' : 'Enter picture in picture'}
          className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-white/10 disabled:opacity-40"
        >
          <PictureInPicture2 aria-hidden="true" size={19} />
        </button>
      </div>

      <div
        className="relative flex min-h-0 flex-1 touch-none items-center justify-center"
        onPointerDown={onGestureStart}
        onPointerMove={onGestureMove}
        onPointerUp={onGestureEnd}
        onPointerCancel={onGestureEnd}
      >
        <video
          ref={videoRef}
          playsInline
          controls={false}
          className="h-full w-full object-contain"
          style={{ filter: `brightness(${brightness})` }}
          onClick={() => { if (!suppressClick.current) togglePlay(); }}
        />
        {hud && (
          <div className="pointer-events-none absolute left-1/2 top-8 flex -translate-x-1/2 items-center gap-3 rounded-2xl bg-black/75 px-4 py-3 text-white shadow-xl backdrop-blur-sm" role="status" aria-live="polite">
            {hud.kind === 'brightness' ? <Sun aria-hidden="true" size={22} /> : hud.kind === 'volume' ? <Volume2 aria-hidden="true" size={22} /> : hud.label === 'Forward' ? <FastForward aria-hidden="true" size={22} /> : <Rewind aria-hidden="true" size={22} />}
            <span className="min-w-0">
              <span className="block text-[11px] uppercase tracking-wide text-white/65">{hud.label}</span>
              <span className="block font-mono text-sm font-semibold tabular-nums">{hud.value}</span>
            </span>
          </div>
        )}
        {error && (
          <p role="alert" className="absolute inset-x-4 top-4 rounded-xl bg-black/75 px-3 py-2 text-center text-xs">
            {error}
          </p>
        )}
      </div>

      <div className="shrink-0 px-4 pb-[calc(var(--safe-area-bottom)+16px)] pt-3">
        <input
          type="range"
          aria-label="Video seek"
          min={0}
          max={Math.max(1, durationMs)}
          value={Math.min(positionMs, durationMs)}
          onChange={(event) => {
            const value = Number(event.target.value);
            if (videoRef.current) videoRef.current.currentTime = value / 1000;
            setPositionMs(value);
          }}
          className="h-6 w-full accent-white"
        />
        <div className="mb-2 flex justify-between font-mono text-[11px] tabular-nums text-white/65">
          <span>{clock(positionMs)}</span>
          <span>{clock(durationMs)}</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={playing ? 'Pause video' : 'Play video'}
            className="grid size-12 place-items-center rounded-full bg-white text-black"
          >
            {playing ? <Pause aria-hidden="true" size={20} fill="currentColor" /> : <Play aria-hidden="true" size={20} fill="currentColor" />}
          </button>
          <Volume2 aria-hidden="true" size={17} className="text-white/60" />
          <span className="text-xs text-white/60">System volume</span>
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            aria-label="Toggle fullscreen"
            className="ml-auto grid size-12 place-items-center rounded-full hover:bg-white/10"
          >
            <Maximize2 aria-hidden="true" size={18} />
          </button>
        </div>
      </div>
    </div>
  );
}
