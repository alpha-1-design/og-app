import { beforeEach, describe, expect, it } from 'vitest';
import { useOgStore } from '../useOgStore';

beforeEach(() => {
  useOgStore.setState({ currentModule: 'home', pendingItemId: null });
});

describe('useOgStore item navigation', () => {
  it('carries a target item into its destination and consumes it once opened', () => {
    useOgStore.getState().openItem('movies', 'film-1');

    expect(useOgStore.getState().currentModule).toBe('movies');
    expect(useOgStore.getState().pendingItemId).toBe('film-1');

    useOgStore.getState().clearPendingItem();
    expect(useOgStore.getState().pendingItemId).toBeNull();
  });

  it('clears an old item target during ordinary navigation', () => {
    useOgStore.getState().openItem('files', 'document-1');
    useOgStore.getState().setModule('home');

    expect(useOgStore.getState().currentModule).toBe('home');
    expect(useOgStore.getState().pendingItemId).toBeNull();
  });
});
