const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;

export function startAutoLock(intervalMs: number, isUnlocked: () => boolean, onLock: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;

  const schedule = () => {
    timer = setTimeout(() => {
      if (isUnlocked()) onLock();
    }, Math.max(0, intervalMs));
  };

  const reset = () => {
    clearTimeout(timer);
    schedule();
  };

  for (const event of ACTIVITY_EVENTS) window.addEventListener(event, reset, { passive: true });
  schedule();

  return () => {
    clearTimeout(timer);
    for (const event of ACTIVITY_EVENTS) window.removeEventListener(event, reset);
  };
}
