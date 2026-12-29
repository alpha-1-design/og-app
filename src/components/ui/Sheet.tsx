import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useBackClose } from '../../services/backNavigation';

interface SheetProps {
  labelledBy: string;
  onClose: () => void;
  children: ReactNode;
  /** `full` is the large detail sheet; `compact` is a short modal; `screen` covers the phone entirely and becomes a dialog on larger screens. */
  size?: 'full' | 'compact' | 'screen';
  panelClassName?: string;
}

const FOCUSABLE =
  'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface DragState {
  startY: number;
  startTime: number;
  active: boolean;
  pointerId: number | null;
}

/**
 * One sheet primitive for the whole app: a bottom sheet on phones, a centred
 * dialog from 640px up. Modal sheets sit above navigation and can be swiped
 * down to dismiss from the grabber or, when content is at its top, from
 * anywhere on the panel. Handles escape, focus trap, focus restore and scroll
 * lock so detail views and modals stop behaving differently from each other.
 */
export function Sheet({ labelledBy, onClose, children, size = 'full', panelClassName = '' }: SheetProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const scrimRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const dragYRef = useRef(0);
  const panelHeightRef = useRef(600);
  const rafRef = useRef<number | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useBackClose(onClose);

  const applyDragStyles = useCallback((y: number, dragging: boolean) => {
    const panel = panelRef.current;
    const scrim = scrimRef.current;
    if (panel) {
      if (dragging) {
        panel.style.transition = 'none';
        panel.style.willChange = 'transform';
        panel.style.transform = `translate3d(0, ${y}px, 0)`;
        panel.style.touchAction = 'none';
      } else {
        panel.style.transition = 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)';
        panel.style.transform = '';
        panel.style.touchAction = '';
        panel.style.willChange = '';
      }
    }
    if (scrim) {
      if (dragging) {
        const progress = Math.min(1, y / Math.max(1, panelHeightRef.current));
        scrim.style.transition = 'none';
        scrim.style.opacity = String(Math.max(0.15, 1 - progress * 0.55));
      } else {
        scrim.style.transition = 'opacity 220ms ease-out';
        scrim.style.opacity = '';
      }
    }
  }, []);

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panelRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab' || !panelRef.current) return;
      const focusable = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (element) => element.offsetParent !== null,
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, []);

  const beginDrag = useCallback((y: number, pointerId: number | null) => {
    if (size === 'screen') return;
    panelHeightRef.current = panelRef.current?.offsetHeight || 600;
    dragYRef.current = 0;
    dragRef.current = { startY: y, startTime: performance.now(), active: false, pointerId };
  }, [size]);

  const moveDrag = useCallback((y: number, prevent: () => void) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dy = y - drag.startY;
    if (dy < 0 || (!drag.active && dy < 6)) return;
    drag.active = true;
    prevent();
    dragYRef.current = Math.min(dy, panelHeightRef.current * 0.9);
    if (rafRef.current === null) {
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        if (dragRef.current?.active) applyDragStyles(dragYRef.current, true);
      });
    }
  }, [applyDragStyles]);

  const endDrag = useCallback(() => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (!drag?.active) return;
    const panelHeight = panelHeightRef.current || 600;
    const distance = dragYRef.current;
    const velocity = distance / Math.max(1, performance.now() - drag.startTime);
    dragYRef.current = 0;
    if (distance > Math.min(140, panelHeight * 0.24) || velocity > 0.5) {
      closeRef.current();
      return;
    }
    applyDragStyles(0, false);
  }, [applyDragStyles]);

  // Native touch listeners are needed because React's touch handlers are
  // passive: swiping a sheet down must be able to cancel content scrolling.
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel || size === 'screen') return undefined;
    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1 || !(event.target instanceof Node) || !panel.contains(event.target)) return;
      const node = event.target instanceof HTMLElement ? event.target : null;
      const scroller = scrollRef.current;
      if (scroller && node && scroller.contains(node) && scroller.scrollTop > 0) return;
      beginDrag(event.touches[0].clientY, null);
    };
    const onTouchMove = (event: TouchEvent) => {
      if (!dragRef.current || event.touches.length !== 1) return;
      moveDrag(event.touches[0].clientY, () => {
        if (event.cancelable) event.preventDefault();
      });
    };
    panel.addEventListener('touchstart', onTouchStart, { passive: true });
    panel.addEventListener('touchmove', onTouchMove, { passive: false });
    panel.addEventListener('touchend', endDrag);
    panel.addEventListener('touchcancel', endDrag);
    return () => {
      panel.removeEventListener('touchstart', onTouchStart);
      panel.removeEventListener('touchmove', onTouchMove);
      panel.removeEventListener('touchend', endDrag);
      panel.removeEventListener('touchcancel', endDrag);
    };
  }, [beginDrag, endDrag, moveDrag, size]);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse' || size === 'screen') return;
    beginDrag(event.clientY, event.pointerId);
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse' || dragRef.current?.pointerId !== event.pointerId) return;
    // Capture only once the gesture is a real drag. Capturing on pointerdown
    // retargets the click to the panel and breaks buttons inside the sheet.
    if (!dragRef.current.active && Math.abs(event.clientY - dragRef.current.startY) >= 6) {
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    moveDrag(event.clientY, () => event.preventDefault());
  };
  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse' || dragRef.current?.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    endDrag();
  };

  // Portalled to <body> so a transformed or isolated ancestor (module entry
  // animations, cards) can never trap the sheet's z-index and let the page
  // paint over it. z-[80] keeps every sheet above the navigation/player chrome.
  return createPortal(
    <div data-modal-sheet="true" className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-6">
      <div
        ref={scrimRef}
        aria-hidden="true"
        onClick={onClose}
        className="og-sheet-scrim absolute inset-0 bg-[var(--scrim)]"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        tabIndex={-1}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className={`og-sheet-panel relative flex w-full flex-col overflow-hidden border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] outline-none motion-safe:animate-[og-sheet-in_260ms_cubic-bezier(0.32,0.72,0,1)] ${
          size === 'screen'
            ? 'h-[100dvh] max-h-none rounded-none border-0 pb-0 pl-[var(--safe-area-left)] pr-[var(--safe-area-right)] pt-[var(--safe-area-top)] shadow-none sm:h-auto sm:p-0 sm:max-h-[92dvh] sm:max-w-2xl sm:rounded-[20px] sm:border sm:shadow-2xl'
            : `max-h-[92dvh] rounded-t-[28px] shadow-2xl sm:rounded-[20px] ${size === 'full' ? 'sm:max-w-2xl' : 'sm:max-w-md'}`
        } ${panelClassName}`}
        style={{
          transition: 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {size !== 'screen' && (
          <div
            aria-hidden="true"
            data-sheet-grabber="true"
            className="mx-auto mt-1 grid h-11 w-full max-w-24 shrink-0 touch-none place-items-center sm:mt-2"
          >
            <span className="h-1 w-10 rounded-full bg-[var(--border-2)]" />
          </div>
        )}
        <div
          ref={scrollRef}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
          style={{ paddingBottom: 'var(--safe-area-bottom)' }}
        >
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}
