import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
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

  // Centre the current line. Scroll maths instead of scrollIntoView so the
  // stage's own rotation cannot nudge the page behind it.
  useLayoutEffect(() => {
    if (!open || !synced || activeLine < 0) return;
    const scroller = scrollerRef.current;
    const line = lineRefs.current[activeLine];
    if (!scroller || !line) return;
    const target = line.offsetTop - scroller.clientHeight / 2 + line.offsetHeight / 2;
    scroller.scrollTo({ top: Math.max(0, target), behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }, [activeLine, open, synced, sideways]);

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

  if (!open) return null;

  const progress = durationMs > 0 ? Math.min(1, Math.max(0, positionMs / durationMs)) : 0;
  const stageStyle = { '--stage-accent': accent, '--stage-glow': glow, '--stage-depth': depth } as CSSProperties;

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
        <div className="absolute inset-0 bg-[radial-gradient(120%_90%_at_50%_50%,transparent_30%,rgba(4,5,6,0.72)_100%)]" />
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

        <div className="relative min-h-0 flex-1">
          <div
            className="absolute inset-0 grid place-items-center"
            style={sideways ? { transform: 'rotate(90deg)' } : undefined}
          >
            <div
              className="relative h-full w-full"
              style={sideways ? { width: '92vh', height: '92vw' } : undefined}
            >
              <div
                ref={scrollerRef}
                className="og-lyric-scroller h-full overflow-y-auto overscroll-contain px-6 py-[38vh] text-center"
              >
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
                    const active = synced && index === activeLine;
                    const timed = typeof line.atMs === 'number';
                    const seekable = Boolean(synced && timed && onSeek);
                    return (
                      <button
                        key={`${line.atMs}-${index}`}
                        type="button"
                        ref={(node) => {
                          lineRefs.current[index] = node;
                        }}
                        onClick={seekable ? () => onSeek?.(line.atMs) : undefined}
                        disabled={!seekable}
                        aria-current={active ? 'true' : undefined}
                        className={clsx(
                          'og-lyric-line mx-auto block w-full max-w-[46ch] px-1 py-1.5 text-balance transition-[opacity,transform,filter] duration-500',
                          'text-[clamp(19px,5.4vw,34px)] font-semibold leading-[1.28] tracking-[-0.02em]',
                          !line.text && 'text-white/25',
                          active
                            ? 'og-lyric-active text-white'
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
