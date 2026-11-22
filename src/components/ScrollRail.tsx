import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { railGeometry, type RailMetrics } from './scrollRailGeometry';

const IDLE_MS = 1100;

function readMetrics(target: HTMLElement): RailMetrics | null {
  const maxScroll = target.scrollHeight - target.clientHeight;
  const rect = target.getBoundingClientRect();
  if (maxScroll < 8 || rect.height < 80) return null;
  return {
    top: rect.top,
    height: rect.height,
    right: Math.max(0, window.innerWidth - rect.right),
    maxScroll,
    progress: Math.min(1, Math.max(0, target.scrollTop / maxScroll)),
    thumbRatio: Math.min(1, target.clientHeight / Math.max(1, target.scrollHeight)),
  };
}

function sameMetrics(a: RailMetrics | null, b: RailMetrics | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    Math.abs(a.top - b.top) < 0.5 &&
    Math.abs(a.height - b.height) < 0.5 &&
    a.right === b.right &&
    a.maxScroll === b.maxScroll &&
    Math.abs(a.progress - b.progress) < 0.0005
  );
}

interface ScrollRailProps {
  /** The element that actually scrolls (the list, section or panel). */
  targetRef: RefObject<HTMLElement | null>;
  /** Spoken name, e.g. "Files". */
  label: string;
  /** Change when the list content resizes without the DOM telling us. */
  refreshKey?: unknown;
}

/**
 * A file-manager style scrollbar. Native scrollbars are hidden app-wide, so
 * long lists get an overlay rail instead: drag the thumb, tap the track to
 * jump, or focus it and use the arrow/page keys.
 */
export function ScrollRail({ targetRef, label, refreshKey }: ScrollRailProps) {
  const [metrics, setMetrics] = useState<RailMetrics | null>(null);
  const [dragging, setDragging] = useState(false);
  const [active, setActive] = useState(false);
  const [hovered, setHovered] = useState(false);
  const frame = useRef<number | null>(null);
  const idleTimer = useRef<number | null>(null);
  const drag = useRef<{
    pointerId: number;
    startY: number;
    startScroll: number;
    maxScroll: number;
    travel: number;
  } | null>(null);

  const sync = useCallback(() => {
    const target = targetRef.current;
    const next = target ? readMetrics(target) : null;
    setMetrics((current) => (sameMetrics(current, next) ? current : next));
  }, [targetRef]);

  const scheduleSync = useCallback(() => {
    if (frame.current !== null) return;
    frame.current = window.requestAnimationFrame(() => {
      frame.current = null;
      sync();
    });
  }, [sync]);

  const markActive = useCallback(() => {
    setActive(true);
    if (idleTimer.current !== null) window.clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(() => setActive(false), IDLE_MS);
  }, []);

  useEffect(() => {
    scheduleSync();
    const target = targetRef.current;
    if (!target) return;

    const onScroll = () => {
      scheduleSync();
      markActive();
    };
    const onResize = () => scheduleSync();
    target.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onResize, { passive: true, capture: true });

    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(onResize) : null;
    observer?.observe(target);
    if (target.firstElementChild) observer?.observe(target.firstElementChild);

    // Filtering, sorting and lazy loading all replace children in place; the
    // container keeps its size, so a mutation observer is what notices.
    let settle: number | null = null;
    const mutations = new MutationObserver(() => {
      scheduleSync();
      if (settle !== null) window.clearTimeout(settle);
      settle = window.setTimeout(scheduleSync, 250);
    });
    mutations.observe(target, { childList: true, subtree: true });

    return () => {
      target.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onResize, { capture: true });
      observer?.disconnect();
      mutations.disconnect();
      if (settle !== null) window.clearTimeout(settle);
      if (frame.current !== null) {
        window.cancelAnimationFrame(frame.current);
        frame.current = null;
      }
      if (idleTimer.current !== null) {
        window.clearTimeout(idleTimer.current);
        idleTimer.current = null;
      }
    };
  }, [markActive, scheduleSync, targetRef]);

  useEffect(() => {
    scheduleSync();
  }, [refreshKey, scheduleSync]);

  const endDrag = useCallback(() => {
    drag.current = null;
    setDragging(false);
    markActive();
  }, [markActive]);

  useEffect(() => {
    if (!dragging) return;
    const onMove = (event: PointerEvent) => {
      const state = drag.current;
      const target = targetRef.current;
      if (!state || !target || event.pointerId !== state.pointerId) return;
      const delta = ((event.clientY - state.startY) / state.travel) * state.maxScroll;
      target.scrollTop = Math.min(state.maxScroll, Math.max(0, state.startScroll + delta));
    };
    const onUp = (event: PointerEvent) => {
      const state = drag.current;
      if (state && event.pointerId !== state.pointerId) return;
      endDrag();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [dragging, endDrag, targetRef]);

  if (!metrics) return null;

  const geometry = railGeometry(metrics);

  const beginDrag = (event: ReactPointerEvent<HTMLElement>, track: HTMLElement) => {
    const target = targetRef.current;
    if (!target) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();

    if (!(event.target as HTMLElement).closest('[data-scroll-thumb]')) {
      // Tapping the track centres the thumb where the finger landed.
      const rect = track.getBoundingClientRect();
      const ratio = (event.clientY - rect.top - geometry.thumbHeight / 2) / Math.max(1, geometry.travel);
      target.scrollTop = Math.min(metrics.maxScroll, Math.max(0, ratio * metrics.maxScroll));
    }

    drag.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startScroll: target.scrollTop,
      maxScroll: metrics.maxScroll,
      travel: Math.max(1, geometry.travel),
    };
    setDragging(true);
    markActive();
  };

  const step = (target: HTMLElement, amount: number) => {
    target.scrollBy({ top: amount, behavior: 'smooth' });
    markActive();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = targetRef.current;
    if (!target) return;
    const page = Math.max(240, target.clientHeight * 0.9);
    const moves: Record<string, number> = {
      ArrowUp: -48,
      ArrowDown: 48,
      PageUp: -page,
      PageDown: page,
      Home: -target.scrollHeight,
      End: target.scrollHeight,
    };
    const amount = moves[event.key];
    if (amount === undefined) return;
    event.preventDefault();
    step(target, amount);
  };

  const visible = dragging || active || hovered;

  return createPortal(
    <div
      aria-hidden={metrics ? undefined : true}
      className="pointer-events-none fixed z-30 flex justify-center"
      style={{ top: metrics.top, height: metrics.height, right: metrics.right + 2, width: 14 }}
    >
      <div
        role="scrollbar"
        tabIndex={0}
        aria-label={`Scroll ${label}`}
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(metrics.progress * 100)}
        onKeyDown={onKeyDown}
        onPointerDown={(event) => beginDrag(event, event.currentTarget)}
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={() => setHovered(false)}
        onFocus={() => setHovered(true)}
        onBlur={() => setHovered(false)}
        className="pointer-events-auto relative w-3.5 touch-none rounded-full outline-none transition-opacity duration-200 focus-visible:ring-2 focus-visible:ring-[var(--focus-ring-color)]"
        style={{ opacity: visible ? 1 : 0 }}
      >
        <span
          aria-hidden
          className="absolute inset-y-0 left-1/2 w-1.5 -translate-x-1/2 rounded-full transition-opacity"
          style={{
            background: 'var(--border-2)',
            opacity: visible ? 0.55 : 0,
          }}
        />
        <span
          data-scroll-thumb
          aria-hidden
          className="absolute left-1/2 -translate-x-1/2 rounded-full shadow-sm transition-[width,background-color] duration-150"
          style={{
            top: geometry.thumbTop,
            height: geometry.thumbHeight,
            width: dragging || hovered ? 8 : 5,
            background: dragging ? 'var(--accent-ink)' : 'var(--muted-2)',
            opacity: dragging ? 0.95 : 0.8,
            cursor: dragging ? 'grabbing' : 'grab',
          }}
        />
      </div>
    </div>,
    document.body,
  );
}
