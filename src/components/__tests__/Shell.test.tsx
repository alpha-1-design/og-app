import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Shell } from '../Shell';
import { hasFullscreenOverlay } from '../../services/fullscreenOverlay';
import { useAuthStore } from '../../store/useAuthStore';
import { useOgStore } from '../../store/useOgStore';

vi.mock('../../modules/ModuleView', () => ({ ModuleView: () => <div>Module content</div> }));

describe('Shell', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    useOgStore.setState({ currentModule: 'notes' });
  });

  afterEach(() => {
    document.querySelectorAll('[data-test-fullscreen]').forEach((node) => node.remove());
    act(() => root.unmount());
    host.remove();
    vi.restoreAllMocks();
  });

  it('shows only implemented destinations in mobile navigation and the desktop rail', () => {
    act(() => root.render(<Shell />));

    const navigation = Array.from(host.querySelectorAll('nav'));
    expect(navigation).toHaveLength(2);
    expect(navigation.map((nav) => Array.from(nav.querySelectorAll('button'), (button) => button.textContent?.trim())))
      .toEqual([['Home', 'Notes', 'Files', 'Music', 'Movies'], ['Home', 'Notes', 'Files', 'Music', 'Movies']]);
    expect(navigation[1].className).toContain('md:hidden');
    expect(navigation[0].parentElement?.className).toContain('md:flex');
    expect(host.querySelector('aside')?.className).toContain('md:flex');
    expect(host.querySelector('main')?.textContent).toBe('Module content');
  });

  it('marks the active destination as the current page and updates on selection', () => {
    act(() => root.render(<Shell />));

    expect(Array.from(host.querySelectorAll('[aria-current="page"]'), (button) => button.textContent?.trim()))
      .toEqual(['Notes', 'Notes']);
    const moviesButton = host.querySelector('nav button:last-child');
    act(() => moviesButton?.dispatchEvent(new MouseEvent('click', { bubbles: true })));

    expect(Array.from(host.querySelectorAll('[aria-current="page"]'), (button) => button.textContent?.trim()))
      .toEqual(['Movies']);
  });

  it('opens the profile menu with Settings and logout actions', () => {
    const logout = vi.spyOn(useAuthStore.getState(), 'logout');
    act(() => root.render(<Shell />));

    const profileButton = host.querySelector<HTMLButtonElement>('button[aria-label="Open profile"]');
    expect(profileButton).not.toBeNull();
    act(() => profileButton?.click());
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    const logoutButton = document.querySelector<HTMLButtonElement>('button[aria-label="Log out"]');
    expect(logoutButton).not.toBeNull();
    act(() => logoutButton?.click());
    expect(logout).toHaveBeenCalledOnce();
  });

  it('opens Settings from the profile menu without adding a sixth tab', () => {
    act(() => root.render(<Shell />));
    act(() => host.querySelector<HTMLButtonElement>('button[aria-label="Open profile"]')?.click());
    const settingsButton = [...document.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent?.includes('Settings'));
    act(() => settingsButton?.click());
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(host.querySelector('header h1')?.textContent).toBe('Settings');
  });

  it('detects fullscreen overlays from their stable DOM signatures only', () => {
    const probe = document.createElement('div');
    const regularSheet = document.createElement('div');
    regularSheet.setAttribute('role', 'dialog');
    regularSheet.className = 'max-h-[92dvh]';
    probe.append(regularSheet);
    expect(hasFullscreenOverlay(probe)).toBe(false);

    const screenSheet = document.createElement('div');
    screenSheet.setAttribute('role', 'dialog');
    screenSheet.className = 'h-[100dvh]';
    probe.append(screenSheet);
    expect(hasFullscreenOverlay(probe)).toBe(true);
    screenSheet.remove();

    const sketch = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    sketch.setAttribute('role', 'application');
    sketch.setAttribute('aria-label', 'Whiteboard. Draw with one finger.');
    probe.append(sketch);
    expect(hasFullscreenOverlay(probe)).toBe(true);
  });

  it.each(['music', 'movies'] as const)('automatically collapses navigation in immersive %s and allows it to be restored', async (module) => {
    useOgStore.setState({ currentModule: module });
    act(() => root.render(<Shell />));

    expect(host.querySelectorAll('nav')).toHaveLength(1);
    const restore = host.querySelector<HTMLButtonElement>('button[aria-label="Show navigation"]');
    expect(restore).not.toBeNull();
    await act(async () => {
      restore?.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(host.querySelectorAll('nav')).toHaveLength(2);

    act(() => useOgStore.getState().setModule('home'));
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(host.querySelectorAll('nav')).toHaveLength(2);
    expect(host.querySelector('button[aria-label="Show navigation"]')).toBeNull();
  });

  it('withholds the floating restore menu while a modal sheet is open', async () => {
    useOgStore.setState({ currentModule: 'music' });
    act(() => root.render(<Shell />));
    expect(host.querySelector('button[aria-label="Show navigation"]')).not.toBeNull();

    const modal = document.createElement('div');
    modal.setAttribute('data-test-fullscreen', '');
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    await act(async () => {
      document.body.append(modal);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(host.querySelector('button[aria-label="Show navigation"]')).toBeNull();

    await act(async () => {
      modal.remove();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(host.querySelector('button[aria-label="Show navigation"]')).not.toBeNull();
  });

  it('collapses the bottom nav into a floating restore button while fullscreen is open', async () => {
    act(() => root.render(<Shell />));
    expect(host.querySelectorAll('nav')).toHaveLength(2);
    expect(host.querySelector('button[aria-label="Show navigation"]')).toBeNull();

    const dialog = document.createElement('div');
    dialog.setAttribute('data-test-fullscreen', '');
    dialog.setAttribute('role', 'dialog');
    dialog.className = 'h-[100dvh]';

    await act(async () => {
      document.body.append(dialog);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    // Only the desktop rail remains; the mobile bar is replaced by the button.
    expect(host.querySelectorAll('nav')).toHaveLength(1);
    const restore = host.querySelector<HTMLButtonElement>('button[aria-label="Show navigation"]');
    expect(restore).not.toBeNull();
    expect(restore?.className).toContain('z-[90]');
    expect(restore?.style.bottom).toContain('safe-area-bottom');

    // Tapping the button restores the nav even while the overlay stays open.
    await act(async () => {
      restore?.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(host.querySelectorAll('nav')).toHaveLength(2);
    expect(host.querySelector('button[aria-label="Show navigation"]')).toBeNull();

    // Closing the overlay returns to the normal bar layout.
    await act(async () => {
      dialog.remove();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(host.querySelectorAll('nav')).toHaveLength(2);
  });
});
