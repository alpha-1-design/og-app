import { useRef, type PointerEvent } from 'react';

interface WaveformTimelineProps {
  bars: number[];
  positionMs: number;
  durationMs: number;
  color: string;
  onSeek: (positionMs: number) => void;
  estimated?: boolean;
}

/**
 * A waveform timeline, not an equaliser. The shape is rendered once and the
 * played layer is revealed with a mask, so nothing redraws while audio runs.
 * The playhead moves linearly because it represents real time.
 */
export function WaveformTimeline({
  bars,
  positionMs,
  durationMs,
  color,
  onSeek,
  estimated = false,
}: WaveformTimelineProps) {
  const root = useRef<HTMLDivElement>(null);
  const ratio = durationMs > 0 ? Math.max(0, Math.min(1, positionMs / durationMs)) : 0;
  const progress = `${(ratio * 100).toFixed(2)}%`;

  const seek = (event: PointerEvent<HTMLDivElement>) => {
    const bounds = root.current?.getBoundingClientRect();
    if (!bounds || bounds.width === 0 || durationMs <= 0) return;
    const fraction = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
    onSeek(Math.round(fraction * durationMs));
  };

  const layer = (played: boolean) => (
    <div
      aria-hidden="true"
      className="absolute inset-0 flex items-center gap-[3px] px-1 py-2"
      style={played ? { clipPath: `inset(0 ${100 - ratio * 100}% 0 0)` } : undefined}
    >
      {bars.map((value, index) => (
        <span
          key={index}
          data-waveform-bar={played ? 'played' : 'base'}
          className="min-w-0 flex-1 rounded-full"
          style={{
            height: `${Math.max(9, value * 100)}%`,
            backgroundColor: played ? color : 'var(--border-2)',
            opacity: played ? 0.92 : 0.5,
          }}
        />
      ))}
    </div>
  );

  return (
    <div
      ref={root}
      data-waveform="timeline"
      data-waveform-estimated={estimated ? 'true' : 'false'}
      aria-hidden="true"
      onPointerDown={seek}
      onPointerMove={(event) => {
        if (event.buttons === 1) seek(event);
      }}
      className="relative h-16 w-full cursor-pointer touch-none overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]"
    >
      {layer(false)}
      {layer(true)}
      <span
        data-waveform-playhead="true"
        className="pointer-events-none absolute inset-y-1 w-px bg-[var(--text)]/70"
        style={{ left: progress }}
      />
      {estimated && (
        <span className="pointer-events-none absolute right-2 top-1 rounded bg-[var(--surface-2)]/90 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] text-[var(--muted)]">
          preview
        </span>
      )}
    </div>
  );
}
