import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Maximize2, Pause, PictureInPicture2, Play, Volume2 } from 'lucide-react';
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
  useBackClose(onClose, true);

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

      <div className="relative flex min-h-0 flex-1 items-center justify-center">
        <video
          ref={videoRef}
          playsInline
          controls={false}
          className="h-full w-full object-contain"
          onClick={togglePlay}
        />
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
