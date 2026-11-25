/**
 * Detects a screen-covering experience from the DOM. `Sheet` (size="screen")
 * and the whiteboard sketch are shared primitives rendered by callers all over
 * the app; those files are intentionally stable, so instead of threading a new
 * context through every caller we look for their stable DOM signatures:
 *  - a `role="dialog"` panel carrying the `h-[100dvh]` class (size="screen"), or
 *  - the fullscreen sketch's `svg[role="application"]` labelled "Whiteboard".
 * Regular `size="full"`/`"compact"` sheets are shorter (max-h-*) and don't match.
 */
/** Marks modal sheets so shell chrome can step out of their way while they are open. */
export const MODAL_SHEET_ATTRIBUTE = 'data-modal-sheet';

export function hasModalSheet(root: ParentNode = document): boolean {
  return root.querySelector(`[${MODAL_SHEET_ATTRIBUTE}="true"], [role="dialog"][aria-modal="true"]`) !== null;
}

export function hasFullscreenOverlay(root: ParentNode = document): boolean {
  const dialogs = Array.from(root.querySelectorAll('[role="dialog"]'));
  if (dialogs.some((dialog) => (dialog.getAttribute('class') ?? '').includes('h-[100dvh]'))) {
    return true;
  }
  return root.querySelector('svg[role="application"][aria-label*="Whiteboard"]') !== null;
}
