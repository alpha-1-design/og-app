import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';

interface PopoverProps {
  /** Element the panel hangs off. */
  anchor: RefObject<HTMLElement | null>;
  open: boolean;
  onClose: () => void;
  /** `end` lines the panel's right edge up with the trigger; `start` its left edge. */
  align?: 'start' | 'end';
  role?: 'menu' | 'dialog';
  className?: string;
  children: ReactNode;
}

const GAP = 6;
const MARGIN = 8;

/**
 * Anchored menu portal. Rendered into <body> at fixed coordinates because a
 * popover nested inside a scrolling or clipped row (the note toolbar scrolls
 * sideways on phones) is painted outside its box and never shows up.
 */
export function Popover({ anchor, open, onClose, align = 'end', role = 'menu', className = '', children }: PopoverProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  const place = useCallback(() => {
    const trigger = anchor.current;
    const panel = panelRef.current;
    if (!trigger || !panel) return;
    const rect = trigger.getBoundingClientRect();
    const width = panel.offsetWidth;
    const height = panel.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const preferred = align === 'end' ? rect.right - width : rect.left;
    const left = Math.min(Math.max(MARGIN, preferred), Math.max(MARGIN, vw - width - MARGIN));

    let top = rect.bottom + GAP;
    if (top + height > vh - MARGIN) {
      const above = rect.top - GAP - height;
      top = above >= MARGIN ? above : Math.max(MARGIN, vh - height - MARGIN);
    }
    setPos({ top, left });
  }, [anchor, align]);

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    place();
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (panelRef.current?.contains(target)) return;
      if (anchor.current?.contains(target)) return;
      onClose();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, place, onClose, anchor]);

  if (!open) return null;

  return createPortal(
    <div
      ref={panelRef}
      role={role}
      style={{
        position: 'fixed',
        top: pos?.top ?? 0,
        left: pos?.left ?? 0,
        zIndex: 60,
        visibility: pos ? 'visible' : 'hidden',
      }}
      className={className}
    >
      {children}
    </div>,
    document.body,
  );
}
