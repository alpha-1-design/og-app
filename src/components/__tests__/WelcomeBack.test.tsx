import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../platform/runtime', () => ({
  getPlatform: () => ({ kind: 'web' }),
}));

import { WelcomeBack } from '../WelcomeBack';

let container: HTMLDivElement;
let root: Root;

function setVisibility(state: 'hidden' | 'visible') {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => state,
  });
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<WelcomeBack />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => 'visible',
  });
});

describe('WelcomeBack', () => {
  it('stays quiet for a short app switch', () => {
    setVisibility('hidden');
    setVisibility('visible');
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });

  it('greets after a long absence and clears on Continue', () => {
    setVisibility('hidden');
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 5 * 60_000);
    setVisibility('visible');

    const dialog = container.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.getAttribute('aria-label')).toBe('Welcome back');
    expect(container.textContent).toContain('5 min');

    const button = Array.from(container.querySelectorAll('button')).find(
      (node) => node.textContent === 'Continue',
    );
    expect(button).toBeDefined();
    act(() => button!.click());
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });
});
