import { useEffect, useRef, type ReactNode } from 'react';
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

/**
 * One sheet primitive for the whole app: a bottom sheet on phones, a centred
 * dialog from 640px up. Handles escape, focus trap, focus restore and scroll lock
 * so detail views and modals stop behaving differently from each other.
 */
export function Sheet({ labelledBy, onClose, children, size = 'full', panelClassName = '' }: SheetProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useBackClose(onClose);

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

  // Portalled to <body> so a transformed or isolated ancestor (module entry
  // animations, cards) can never trap the sheet's z-index and let the page
  // paint over it.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <div
        aria-hidden="true"
        onClick={onClose}
        className="absolute inset-0 bg-[var(--scrim)] motion-safe:animate-[og-fade-in_200ms_ease-out]"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        tabIndex={-1}
        className={`relative flex w-full flex-col overflow-hidden border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] outline-none motion-safe:animate-[og-sheet-in_300ms_cubic-bezier(0.32,0.72,0,1)] ${
          size === 'screen'
            ? 'h-[100dvh] max-h-none rounded-none border-0 pb-0 pl-[var(--safe-area-left)] pr-[var(--safe-area-right)] pt-[var(--safe-area-top)] shadow-none sm:h-auto sm:p-0 sm:max-h-[92dvh] sm:max-w-2xl sm:rounded-[20px] sm:border sm:shadow-2xl'
            : `max-h-[92dvh] rounded-t-[28px] shadow-2xl sm:rounded-[20px] ${size === 'full' ? 'sm:max-w-2xl' : 'sm:max-w-md'}`
        } ${panelClassName}`}
      >
        {size !== 'screen' && (
          <div aria-hidden="true" className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-[var(--border-2)] sm:hidden" />
        )}
        <div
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
