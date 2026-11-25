import { afterEach, describe, expect, it, vi } from 'vitest';
import { BACKGROUND_LOCK_GRACE_MS, beginTrustedAbsence, startAutoLock } from '../autoLock';

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  document.dispatchEvent(new Event('visibilitychange'));
}

afterEach(() => {
  vi.useRealTimers();
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
});

// The trusted-absence counter is module state shared by every startAutoLock, so
// these live in their own file: another suite's open system trip would otherwise
// decide the outcome of the follow-up assertions.
describe('autoLock — OG own screens', () => {
  it('does not lock on return from one of OG’s own screens', () => {
    vi.useFakeTimers();
    const onLock = vi.fn();
    const stop = startAutoLock(60 * 60_000, () => true, onLock);
    const endAbsence = beginTrustedAbsence();

    // Watching a video for twenty minutes is not time away from OG.
    setVisibility('hidden');
    vi.advanceTimersByTime(20 * 60_000);
    setVisibility('visible');
    expect(onLock).not.toHaveBeenCalled();

    endAbsence();
    setVisibility('hidden');
    vi.advanceTimersByTime(BACKGROUND_LOCK_GRACE_MS + 5_000);
    setVisibility('visible');
    expect(onLock).toHaveBeenCalledTimes(1);
    stop();
  });

  it('keeps the return trusted when the own screen closes while still hidden', () => {
    vi.useFakeTimers();
    const onLock = vi.fn();
    const stop = startAutoLock(60 * 60_000, () => true, onLock);
    const endAbsence = beginTrustedAbsence();

    setVisibility('hidden');
    vi.advanceTimersByTime(60_000);
    // The native activity result arrives before the WebView reports itself visible.
    endAbsence();
    setVisibility('visible');
    expect(onLock).not.toHaveBeenCalled();

    setVisibility('hidden');
    vi.advanceTimersByTime(BACKGROUND_LOCK_GRACE_MS + 5_000);
    setVisibility('visible');
    expect(onLock).toHaveBeenCalledTimes(1);
    stop();
  });
});
