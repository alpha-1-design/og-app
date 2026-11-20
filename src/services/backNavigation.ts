import { useEffect, useRef } from 'react';
import { getPlatform } from '../platform/runtime';

/**
 * Android's Back button reaches the WebView as history navigation. One sentinel history entry is
 * kept while anything can still be dismissed, so Back closes the top-most sheet first, then walks
 * a tab back to Home, and only then leaves the app.
 *
 * On Android the hardware button is additionally wired through Capacitor's App plugin
 * (`startHardwareBackHandling`): once JS listens for `backButton`, Capacitor hands over control
 * entirely, so the flow no longer depends on webview history at all — Back dismisses layers,
 * then walks back to Home, and only exits the app when nothing is left to go back to.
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
let hardwareStarted = false;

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
  // Android takes the deterministic plugin path; sentinels would only pollute
  // webview history that the hardware button no longer walks.
  if (getPlatform().kind === 'capacitor') return;
  if (stack.length > 0 || root?.canGoBack()) pushSentinel();
  else dropSentinel();
}

/**
 * Consumes one hardware Back press: closes the top-most layer, then walks the
 * tab back, and reports `false` when nothing is left (caller exits the app).
 * Exported for tests; Android only.
 */
export function handleHardwareBack(): boolean {
  const top = stack.pop();
  if (top) {
    top();
    reconcile();
    return true;
  }
  if (root?.canGoBack()) {
    root.goBack();
    reconcile();
    return true;
  }
  return false;
}

/**
 * Wires the Android hardware Back button to the layer stack. Call once at
 * startup; a no-op on other platforms.
 */
export function startHardwareBackHandling(): void {
  if (hardwareStarted || getPlatform().kind !== 'capacitor') return;
  hardwareStarted = true;
  void import('../platform/capacitor/appEvents')
    .then(async ({ appEvents }) => {
      await appEvents.addListener('backButton', () => {
        if (!handleHardwareBack()) {
          void appEvents.exitApp().catch(() => undefined);
        }
      });
      reconcile();
    })
    .catch(() => undefined);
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
