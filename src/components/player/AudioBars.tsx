import { clsx } from 'clsx';

/**
 * A playing indicator, not a spectrum analyser: three bars that pulse while
 * audio is running. Static (and flat) when paused, so it always states the
 * truth. Motion is suppressed under prefers-reduced-motion.
 */
export function AudioBars({ playing, className, size = 'sm' }: { playing: boolean; className?: string; size?: 'sm' | 'md' }) {
  const heights = size === 'md' ? 'h-4' : 'h-3';
  return (
    <span
      aria-hidden="true"
      className={clsx('inline-flex shrink-0 items-end gap-[2px]', heights, className)}
    >
      {[0, 1, 2].map((bar) => (
        <span
          key={bar}
          className={clsx(
            'w-[3px] rounded-full bg-current',
            playing ? 'og-eq-bar' : 'h-1 opacity-60',
          )}
          style={playing ? { animationDelay: `${bar * 180}ms`, height: '55%' } : undefined}
        />
      ))}
    </span>
  );
}
