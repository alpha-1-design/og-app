import { flushSync } from 'react-dom';
import { MODULES } from '../config/appModules';
import { useOgStore, type Module } from '../store/useOgStore';

/**
 * Navigation transitions.
 *
 * A tab switch is one browser view transition: the outgoing view and the
 * incoming one are animated together, so the screen never flashes empty
 * between them. Only the elements carrying a `view-transition-name` take part
 * (see `.og-view-name` in globals.css); the header and nav stay put.
 *
 * Everything here degrades on its own:
 *  - no View Transitions API, or "reduce motion" on: the state change is
 *    applied directly and `.og-view-in` keeps the old enter animation;
 *  - the browser skips an interrupted transition by itself, so quick repeated
 *    taps simply land on the last one.
 */

const DIRECTION_ATTRIBUTE = 'data-og-view';
/** Long enough for the longest fallback enter animation (340 ms). */
const FALLBACK_MS = 600;

export type TravelDirection = 'forward' | 'back';

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * When the browser runs the crossfade itself the old enter animation must not
 * be present at all: re-enabling it when the transition ends would slide the
 * new view a second time (and make buttons move under a tap).
 */
export const hasNativeViewTransitions = typeof document !== 'undefined'
  && typeof document.startViewTransition === 'function'
  && !prefersReducedMotion();

function startViewTransition(apply: () => void): ViewTransition | null {
  if (typeof document === 'undefined' || prefersReducedMotion()) return null;
  const start = typeof document.startViewTransition === 'function' ? document.startViewTransition.bind(document) : null;
  if (!start) return null;
  try {
    // The DOM has to change before the browser captures the "new" state, so
    // the store update is committed synchronously inside the callback.
    return start(() => { flushSync(apply); });
  } catch {
    return null;
  }
}

/** Applies a state change as one crossfade. `apply` must change what is on screen. */
export function changeView(apply: () => void, direction: TravelDirection = 'forward'): void {
  if (typeof document === 'undefined') {
    apply();
    return;
  }
  const root = document.documentElement;
  root.setAttribute(DIRECTION_ATTRIBUTE, `vt-${direction}`);
  const transition = startViewTransition(apply);
  if (transition) {
    void transition.finished
      .catch(() => undefined)
      .finally(() => root.removeAttribute(DIRECTION_ATTRIBUTE));
    return;
  }
  // Fallback: let `.og-view-in` play, and tell it which way to slide.
  root.setAttribute(DIRECTION_ATTRIBUTE, `fallback-${direction}`);
  apply();
  if (direction === 'back') {
    window.setTimeout(() => root.removeAttribute(DIRECTION_ATTRIBUTE), FALLBACK_MS);
  } else {
    root.removeAttribute(DIRECTION_ATTRIBUTE);
  }
}

function directionBetween(from: Module, to: Module): TravelDirection {
  const order = MODULES.map(({ id }) => id);
  return order.indexOf(to) < order.indexOf(from) ? 'back' : 'forward';
}

/** Switches tab with the shared crossfade. A no-op when that tab is already open. */
export function navigateToModule(next: Module): void {
  const store = useOgStore.getState();
  if (store.currentModule === next) return;
  changeView(() => store.setModule(next), directionBetween(store.currentModule, next));
}

/** Opens an item in its module, crossfading only when that means changing tab. */
export function navigateToItem(module: Module, itemId: string): void {
  const store = useOgStore.getState();
  if (store.currentModule === module) {
    store.openItem(module, itemId);
    return;
  }
  changeView(() => store.openItem(module, itemId), directionBetween(store.currentModule, module));
}
