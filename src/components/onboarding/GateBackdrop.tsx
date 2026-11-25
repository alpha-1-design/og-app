import type { CSSProperties } from 'react';

/**
 * Depth behind the Welcome and lock screens: three overlapping colour pools
 * in the section accents, a lit centre and darker edges. It is purely
 * decorative, paints once, and then never changes, so it costs nothing while
 * the screen is open.
 */
const POOLS = {
  '--ambient-a': 'var(--gate-a)',
  '--ambient-b': 'var(--gate-b)',
  '--ambient-c': 'var(--gate-c)',
} as CSSProperties;

export function GateBackdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 isolate z-[-1] overflow-hidden">
      <div className="og-artwork-ambient og-gate-bloom" style={POOLS} />
      <div className="og-gate-vignette" />
    </div>
  );
}
