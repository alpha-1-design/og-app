import { useEffect, useRef } from 'react';

/**
 * Android's Back button reaches the WebView as history navigation. One sentinel history entry is
 * kept while anything can still be dismissed, so Back closes the top-most sheet first, then walks
 * a tab back to Home, and only then leaves the app.
 */
type Handler = () => void;

interface RootBack {
  canGoBack: () => boolean;
  goBack: () => void;
}

const stack: Handler[] = [];
let root: RootBack | null = null;
let sentinel = false;
let skipPops = 0;
let listening = false;

function pushSentinel(): void {
  if (sentinel) return;
  window.history.pushState({ og: 'back' }, '');
  sentinel = true;
}

function dropSentinel(): void {
  if (!sentinel) return;
  sentinel = false;
  skipPops += 1;
  window.history.back();
}

function reconcile(): void {
  if (typeof window === 'undefined') return;
  if (!listening) {
    listening = true;
    window.addEventListener('popstate', () => {
      if (skipPops > 0) {
        skipPops -= 1;
        return;
      }
      sentinel = false;
      const top = stack.pop();
      if (top) top();
      else root?.goBack();
      reconcile();
    });
  }
  if (stack.length > 0 || root?.canGoBack()) pushSentinel();
  else dropSentinel();
}

/** Registers a dismiss handler for the top-most layer. Returns the unregister function. */
export function registerBackHandler(handler: Handler): () => void {
  stack.push(handler);
  reconcile();
  return () => {
    const index = stack.lastIndexOf(handler);
    if (index >= 0) stack.splice(index, 1);
    reconcile();
  };
}

/** Lets Back step out of a tab (for example back to Home) once no layer is open. */
export function setRootBack(next: RootBack | null): void {
  root = next;
  reconcile();
}

export function notifyRootChanged(): void {
  reconcile();
}

/** Closes `onClose` when Android Back is pressed while `active`. */
export function useBackClose(onClose: () => void, active = true): void {
  const latest = useRef(onClose);
  latest.current = onClose;
  useEffect(() => {
    if (!active) return undefined;
    return registerBackHandler(() => latest.current());
  }, [active]);
}
