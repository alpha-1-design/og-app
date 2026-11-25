import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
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
  const scrollRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const dragYRef = useRef(0);
  const [dragY, setDragY] = useState(0);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useBackClose(onClose);
  dragYRef.current = dragY;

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
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, []);

  const beginDrag = useCallback((y: number, pointerId: number | null) => {
    if (size === 'screen') return;
    dragRef.current = { startY: y, startTime: Date.now(), active: false, pointerId };
  }, [size]);

  const moveDrag = useCallback((y: number, prevent: () => void) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dy = y - drag.startY;
    if (dy < 0 || (!drag.active && dy < 6)) return;
    drag.active = true;
    prevent();
    setDragY(Math.min(dy, (panelRef.current?.offsetHeight ?? 600) * 0.9));
  }, []);

  const endDrag = useCallback(() => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag?.active) return;
    const panelHeight = panelRef.current?.offsetHeight ?? 600;
    const distance = dragYRef.current;
    const velocity = distance / Math.max(1, Date.now() - drag.startTime);
    if (distance > Math.min(140, panelHeight * 0.24) || velocity > 0.5) closeRef.current();
    setDragY(0);
  }, []);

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

  const dragging = dragY > 0;
  const dragProgress = Math.min(1, dragY / Math.max(1, panelRef.current?.offsetHeight ?? 600));

  // Portalled to <body> so a transformed or isolated ancestor (module entry
  // animations, cards) can never trap the sheet's z-index and let the page
  // paint over it. z-[80] keeps every sheet above the navigation/player chrome.
  return createPortal(
    <div data-modal-sheet="true" className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-6">
      <div
        aria-hidden="true"
        onClick={onClose}
        className="absolute inset-0 bg-[var(--scrim)] motion-safe:animate-[og-fade-in_200ms_ease-out]"
        style={dragging ? { opacity: Math.max(0.15, 1 - dragProgress * 0.55) } : undefined}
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
        className={`relative flex w-full flex-col overflow-hidden border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] outline-none motion-safe:animate-[og-sheet-in_300ms_cubic-bezier(0.32,0.72,0,1)] ${
          size === 'screen'
            ? 'h-[100dvh] max-h-none rounded-none border-0 pb-0 pl-[var(--safe-area-left)] pr-[var(--safe-area-right)] pt-[var(--safe-area-top)] shadow-none sm:h-auto sm:p-0 sm:max-h-[92dvh] sm:max-w-2xl sm:rounded-[20px] sm:border sm:shadow-2xl'
            : `max-h-[92dvh] rounded-t-[28px] shadow-2xl sm:rounded-[20px] ${size === 'full' ? 'sm:max-w-2xl' : 'sm:max-w-md'}`
        } ${panelClassName}`}
        style={{
          transform: dragging ? `translate3d(0, ${dragY}px, 0)` : undefined,
          transition: dragging ? 'none' : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)',
          touchAction: dragging ? 'none' : undefined,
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
