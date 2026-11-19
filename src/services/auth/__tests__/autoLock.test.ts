import { afterEach, describe, expect, it, vi } from 'vitest';
import { BACKGROUND_LOCK_GRACE_MS, startAutoLock } from '../autoLock';

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  document.dispatchEvent(new Event('visibilitychange'));
}

afterEach(() => {
  vi.useRealTimers();
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
});

describe('startAutoLock', () => {
  it('locks the library on return from the background', () => {
    vi.useFakeTimers();
    const onLock = vi.fn();
    const stop = startAutoLock(60 * 60_000, () => true, onLock);

    setVisibility('hidden');
    vi.advanceTimersByTime(BACKGROUND_LOCK_GRACE_MS + 5_000);
    setVisibility('visible');

    expect(onLock).toHaveBeenCalledTimes(1);
    stop();
  });

  it('stays unlocked after a short system dialog', () => {
    vi.useFakeTimers();
    const onLock = vi.fn();
    const stop = startAutoLock(60 * 60_000, () => true, onLock);

    setVisibility('hidden');
    vi.advanceTimersByTime(1_000);
    setVisibility('visible');

    expect(onLock).not.toHaveBeenCalled();
    stop();
  });

  it('still locks when the idle window elapses', () => {
    vi.useFakeTimers();
    const onLock = vi.fn();
    const stop = startAutoLock(60_000, () => true, onLock);

    vi.advanceTimersByTime(60_000);

    expect(onLock).toHaveBeenCalledTimes(1);
    stop();
  });
});
