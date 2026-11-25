import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useOgStore } from '../../store/useOgStore';
import { navigateToItem, navigateToModule } from '../viewTransition';

interface FakeTransition {
  update: () => void;
  finished: Promise<void>;
  resolve: () => void;
}

const nativeMatchMedia = window.matchMedia;

describe('viewTransition', () => {
  let started: FakeTransition[];

  beforeEach(() => {
    started = [];
    useOgStore.setState({ currentModule: 'home', pendingItemId: null });
    document.documentElement.removeAttribute('data-og-view');
    const start = vi.fn((update: () => void) => {
      let resolve!: () => void;
      const finished = new Promise<void>((done) => { resolve = done; });
      const transition: FakeTransition = { update, finished, resolve };
      started.push(transition);
      return transition;
    });
    Object.defineProperty(document, 'startViewTransition', { configurable: true, value: start });
  });

  afterEach(() => {
    Object.defineProperty(document, 'startViewTransition', { configurable: true, value: undefined });
    window.matchMedia = nativeMatchMedia;
  });

  const settle = async () => {
    await Promise.resolve();
    await Promise.resolve();
  };

  it('moves to another tab inside one browser transition', async () => {
    navigateToModule('notes');

    // Nothing changes until the browser asks for the new state.
    expect(started).toHaveLength(1);
    expect(useOgStore.getState().currentModule).toBe('home');
    expect(document.documentElement.getAttribute('data-og-view')).toBe('vt-forward');

    started[0].update();
    expect(useOgStore.getState().currentModule).toBe('notes');

    started[0].resolve();
    await settle();
    expect(document.documentElement.hasAttribute('data-og-view')).toBe(false);
  });

  it('marks a switch towards the start of the bar as travelling back', () => {
    useOgStore.setState({ currentModule: 'music' });
    navigateToModule('files');
    expect(document.documentElement.getAttribute('data-og-view')).toBe('vt-back');
    started[0].resolve();
  });

  it('does nothing when that tab is already open', () => {
    navigateToModule('home');
    expect(started).toHaveLength(0);
    expect(document.documentElement.hasAttribute('data-og-view')).toBe(false);
  });

  it('opens an item without a transition when its tab is already open', () => {
    navigateToItem('home', 'note-1');
    expect(started).toHaveLength(0);
    expect(useOgStore.getState().pendingItemId).toBe('note-1');
  });

  it('crossfades when opening an item means changing tab', () => {
    navigateToItem('notes', 'note-1');
    expect(started).toHaveLength(1);
    started[0].update();
    expect(useOgStore.getState().currentModule).toBe('notes');
    expect(useOgStore.getState().pendingItemId).toBe('note-1');
    started[0].resolve();
  });

  it('applies the change directly when the browser cannot crossfade', () => {
    Object.defineProperty(document, 'startViewTransition', { configurable: true, value: undefined });
    useOgStore.setState({ currentModule: 'movies' });

    navigateToModule('home');

    expect(started).toHaveLength(0);
    expect(useOgStore.getState().currentModule).toBe('home');
    // The fallback enter animation still learns which way to slide.
    expect(document.documentElement.getAttribute('data-og-view')).toBe('fallback-back');
  });

  it('skips the crossfade when the user prefers reduced motion', () => {
    window.matchMedia = vi.fn(() => ({ matches: true }) as unknown as MediaQueryList);

    navigateToModule('music');

    expect(started).toHaveLength(0);
    expect(useOgStore.getState().currentModule).toBe('music');
    expect(document.documentElement.hasAttribute('data-og-view')).toBe(false);
  });

  it('still changes tab if the browser transition throws', () => {
    Object.defineProperty(document, 'startViewTransition', {
      configurable: true,
      value: vi.fn(() => {
        throw new Error('not supported');
      }),
    });

    navigateToModule('files');

    expect(useOgStore.getState().currentModule).toBe('files');
  });
});
