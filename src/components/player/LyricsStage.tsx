import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { clsx } from 'clsx';
import { Pause, Play, RotateCw, X } from 'lucide-react';
import { useBackClose } from '../../services/backNavigation';
import type { LyricLine } from '../../services/lyrics';

interface LyricsStageProps {
  open: boolean;
  onClose: () => void;
  title: string;
  artist: string;
  lines: LyricLine[];
  /** True when line times come from LRC or a manual sync pass. */
  synced: boolean;
  activeLine: number;
  positionMs: number;
  durationMs: number;
  isPlaying: boolean;
  /** Cover-derived colours so the stage belongs to the track. */
  accent: string;
  glow: string;
  depth: string;
  onSeek?: (positionMs: number) => void;
  onTogglePlay?: () => void;
  onEdit?: () => void;
}

function formatClock(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, '0')}`;
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Full-screen lyrics. Built like a stage rather than a dialog: the artwork's
 * own colours drift behind the words, the current line glows and the rest sit
 * back, and the whole board can be turned on its side for a lyric-video read.
 * Tapping a timed line seeks to it, so the screen doubles as a scrubber.
 */
export function LyricsStage({
  open,
  onClose,
  title,
  artist,
  lines,
  synced,
  activeLine,
  positionMs,
  durationMs,
  isPlaying,
  accent,
  glow,
  depth,
  onSeek,
  onTogglePlay,
  onEdit,
}: LyricsStageProps) {
  const [sideways, setSideways] = useState(false);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<Array<HTMLButtonElement | null>>([]);
  useBackClose(onClose, open);

  // A sheet can be labelled synced but hold no usable timestamps (plain text
  // saved as lyrics, a manual sync pass that only touched the first line).
  // Treat that as untimed so the board still walks the song instead of
  // standing still on one line forever.
  const timedSheet = synced && lines.some((line) => typeof line.atMs === 'number' && line.atMs > 0);
  const estimatedLine = !timedSheet && lines.length > 0 && durationMs > 0
    ? Math.min(lines.length - 1, Math.floor((Math.max(0, positionMs) / durationMs) * lines.length))
    : -1;
  const followLine = timedSheet ? activeLine : estimatedLine;
  const followRef = useRef(followLine);
  followRef.current = followLine;
  const openedRef = useRef(false);

  // Centre the current line. Measured against the scroller's own box: the
  // buttons' offsetParent is the rotated wrapper, so offsetTop pointed at the
  // wrong origin and the board barely moved.
  const centreLine = useCallback((behavior: ScrollBehavior) => {
    const index = followRef.current;
    const scroller = scrollerRef.current;
    if (index < 0 || !scroller) return;
    const line = lineRefs.current[index];
    if (!line) return;
    const scrollerBox = scroller.getBoundingClientRect();
    const lineBox = line.getBoundingClientRect();
    const top = lineBox.top - scrollerBox.top + scroller.scrollTop - scroller.clientHeight / 2 + lineBox.height / 2;
    const max = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    scroller.scrollTo({ top: Math.min(max, Math.max(0, top)), behavior });
  }, []);

  useLayoutEffect(() => {
    if (!open) {
      openedRef.current = false;
      return;
    }
    // The first centring must be instant. A smooth scroll starting from the
    // top made the board visibly jump as it opened, then fight the follow line.
    const first = !openedRef.current;
    openedRef.current = true;
    centreLine(first || prefersReducedMotion() ? 'auto' : 'smooth');
  }, [centreLine, followLine, lines.length, open, sideways]);

  // The portal has no measurable layout until after the first paint, so the
  // line is centred again one frame later. Without this the board could open
  // at the top of the sheet and stay there.
  useEffect(() => {
    if (!open) return undefined;
    const frame = window.requestAnimationFrame(() => centreLine('auto'));
    return () => window.cancelAnimationFrame(frame);
  }, [centreLine, open]);

  useEffect(() => {
    if (!open) setSideways(false);
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  const progress = durationMs > 0 ? Math.min(1, Math.max(0, positionMs / durationMs)) : 0;
  const stageStyle = { '--stage-accent': accent, '--stage-glow': glow, '--stage-depth': depth } as CSSProperties;
  const stars = useMemo(() => {
    let seed = 7;
    for (const char of `${title}|${artist}`) seed = (seed * 33 + char.charCodeAt(0)) >>> 0;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    return Array.from({ length: 64 }, () => ({
      left: random() * 100,
      top: random() * 100,
      size: 0.8 + random() * 1.9,
      delay: random() * 6,
      duration: 2.6 + random() * 4.2,
      opacity: 0.22 + random() * 0.55,
    }));
  }, [artist, title]);

  if (!open) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Lyrics for ${title || 'this track'}`}
      className="fixed inset-0 z-[120] overflow-hidden bg-[#060708] text-white"
      style={stageStyle}
    >
      {/* The colour bed. Three slow blobs from the cover palette, plus a
          vignette so the type always has something quiet to sit on. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div
          className="og-lyric-blob og-lyric-blob-a"
          style={{ background: `radial-gradient(circle at 30% 30%, ${glow}, transparent 62%)` }}
        />
        <div
          className="og-lyric-blob og-lyric-blob-b"
          style={{ background: `radial-gradient(circle at 70% 60%, ${accent}, transparent 64%)` }}
        />
        <div
          className="og-lyric-blob og-lyric-blob-c"
          style={{ background: `radial-gradient(circle at 50% 50%, ${depth}, transparent 68%)` }}
        />
        {/* A colour wash that does not depend on the cover palette: some
            covers are almost black, and the stage must never go flat. */}
        <div className="og-lyric-aurora absolute inset-0" />
        <div className="absolute inset-0 bg-[radial-gradient(120%_90%_at_50%_50%,transparent_30%,rgba(4,5,6,0.72)_100%)]" />
        {stars.map((star, index) => (
          <span
            key={index}
            aria-hidden="true"
            className="og-star"
            style={{
              left: `${star.left}%`,
              top: `${star.top}%`,
              width: star.size,
              height: star.size,
              opacity: star.opacity,
              animationDelay: `${star.delay}s`,
              animationDuration: `${star.duration}s`,
            }}
          />
        ))}
      </div>

      <div className="relative flex h-full flex-col">
        <header className="flex items-start gap-3 px-4 pb-2 pt-[calc(var(--safe-area-top)+10px)]">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold leading-tight">{title || 'Untitled'}</p>
            {artist && <p className="truncate text-xs text-white/55">{artist}</p>}
          </div>
          <button
            type="button"
            onClick={() => setSideways((value) => !value)}
            aria-pressed={sideways}
            aria-label={sideways ? 'Read lyrics upright' : 'Turn lyrics sideways'}
            title={sideways ? 'Read upright' : 'Sideways'}
            className="grid size-11 shrink-0 place-items-center rounded-full bg-white/8 text-white/70 backdrop-blur transition-colors hover:bg-white/14 hover:text-white"
          >
            <RotateCw size={17} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close lyrics"
            className="grid size-11 shrink-0 place-items-center rounded-full bg-white/8 text-white/70 backdrop-blur transition-colors hover:bg-white/14 hover:text-white"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="relative min-h-0 flex-1 overflow-hidden">
          <div
            className="absolute inset-0"
            style={sideways ? { transform: 'rotate(90deg)' } : undefined}
          >
            <div
              className="relative h-full w-full"
              style={sideways ? { width: '92vh', height: '92vw' } : undefined}
            >
              {/* A plain flex/block chain with a fixed-height scroller. The old
                  centred grid wrapper gave the box no definite height on some
                  Android WebViews, so the list never scrolled by hand. */}
              <div
                ref={scrollerRef}
                data-lyrics-scroller="true"
                className="og-lyric-scroller h-full w-full overflow-y-auto overscroll-contain px-6 text-center"
                style={{ touchAction: 'pan-y', WebkitOverflowScrolling: 'touch' }}
              >
                <div aria-hidden="true" className="h-[38vh]" />
                {lines.length === 0 ? (
                  <div className="mx-auto max-w-sm">
                    <p className="text-lg font-medium text-white/80">No lyrics for this track yet.</p>
                    <p className="mt-2 text-sm leading-relaxed text-white/50">
                      Lyrics from the file, a sidecar or a sync pass appear here. You can also paste your own.
                    </p>
                    {onEdit && (
                      <button
                        type="button"
                        onClick={onEdit}
                        className="mt-4 min-h-11 rounded-full border border-white/15 px-4 text-sm font-medium text-white/80 hover:bg-white/10"
                      >
                        Add lyrics
                      </button>
                    )}
                  </div>
                ) : (
                  lines.map((line, index) => {
                    const active = timedSheet && index === activeLine;
                    const estimated = !timedSheet && index === followLine;
                    const timed = typeof line.atMs === 'number';
                    const seekable = Boolean(timedSheet && timed && onSeek);
                    return (
                      <button
                        key={`${line.atMs}-${index}`}
                        type="button"
                        ref={(node) => {
                          lineRefs.current[index] = node;
                        }}
                        onClick={seekable ? () => onSeek?.(line.atMs) : undefined}
                        aria-disabled={seekable ? undefined : true}
                        aria-current={active ? 'true' : undefined}
                        className={clsx(
                          'og-lyric-line mx-auto block w-full max-w-[46ch] px-1 py-1.5 text-balance transition-[opacity,transform,filter] duration-500',
                          'text-[clamp(19px,5.4vw,34px)] font-semibold leading-[1.28] tracking-[-0.02em]',
                          !line.text && 'text-white/25',
                          active
                            ? 'og-lyric-active text-white'
                            : estimated
                              ? 'translate-y-[-2px] scale-[1.03] text-white/70'
                              : line.text
                                ? 'text-white/32 hover:text-white/60'
                                : '',
                          seekable ? 'cursor-pointer' : 'cursor-default',
                        )}
                      >
                        {line.text || '♪'}
                      </button>
                    );
                  })
                )}
                <div aria-hidden="true" className="h-[38vh]" />
              </div>
            </div>
          </div>
        </div>

        <footer
          className="relative px-5 pb-[calc(var(--safe-area-bottom)+14px)] pt-2"
          style={sideways ? { opacity: 0.9 } : undefined}
        >
          <div className="mx-auto mb-3 h-1 w-full max-w-md overflow-hidden rounded-full bg-white/12">
            <div
              className="h-full rounded-full transition-[width] duration-500"
              style={{ width: `${progress * 100}%`, background: `linear-gradient(90deg, ${glow}, ${accent})` }}
            />
          </div>
          <div className="flex items-center justify-center gap-6">
            <span className="w-12 text-right font-mono text-[11px] tabular-nums text-white/55">{formatClock(positionMs)}</span>
            {onTogglePlay && (
              <button
                type="button"
                onClick={onTogglePlay}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="grid size-12 place-items-center rounded-full bg-white/12 text-white backdrop-blur transition-colors hover:bg-white/20"
              >
                {isPlaying ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" className="ml-0.5" />}
              </button>
            )}
            <span className="w-12 font-mono text-[11px] tabular-nums text-white/55">{formatClock(durationMs)}</span>
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
