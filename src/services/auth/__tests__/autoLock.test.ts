import { afterEach, describe, expect, it, vi } from 'vitest';
import { BACKGROUND_LOCK_GRACE_MS, SYSTEM_TRIP_MAX_MS, beginSystemTrip, startAutoLock } from '../autoLock';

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

  it('does not lock on return from an open system trip, however long it takes', () => {
    vi.useFakeTimers();
    const onLock = vi.fn();
    const stop = startAutoLock(60 * 60_000, () => true, onLock);
    const endTrip = beginSystemTrip();

    setVisibility('hidden');
    vi.advanceTimersByTime(SYSTEM_TRIP_MAX_MS / 2);
    setVisibility('visible');

    expect(onLock).not.toHaveBeenCalled();

    // Once the system call settles, the normal grace rules apply again.
    endTrip();
    setVisibility('hidden');
    vi.advanceTimersByTime(BACKGROUND_LOCK_GRACE_MS + 5_000);
    setVisibility('visible');
    expect(onLock).toHaveBeenCalledTimes(1);
    stop();
  });

  it('locks again once an abandoned trip expires', () => {
    vi.useFakeTimers();
    const onLock = vi.fn();
    const stop = startAutoLock(60 * 60_000, () => true, onLock);
    beginSystemTrip();

    setVisibility('hidden');
    vi.advanceTimersByTime(SYSTEM_TRIP_MAX_MS + 5_000);
    setVisibility('visible');

    expect(onLock).toHaveBeenCalledTimes(1);
    stop();
  });

  it('does not lock on the idle timer while a trip is open', () => {
    vi.useFakeTimers();
    const onLock = vi.fn();
    const stop = startAutoLock(60_000, () => true, onLock);
    const endTrip = beginSystemTrip();

    vi.advanceTimersByTime(60_000);
    expect(onLock).not.toHaveBeenCalled();

    endTrip();
    vi.advanceTimersByTime(60_000);
    expect(onLock).toHaveBeenCalledTimes(1);
    stop();
  });
});
