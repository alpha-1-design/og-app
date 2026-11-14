import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Shell } from '../Shell';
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
    act(() => root.unmount());
    host.remove();
    vi.restoreAllMocks();
  });

  it('shows only implemented destinations in mobile navigation and the desktop rail', () => {
    act(() => root.render(<Shell />));

    const navigation = Array.from(host.querySelectorAll('nav'));
    expect(navigation).toHaveLength(2);
    expect(navigation.map((nav) => Array.from(nav.querySelectorAll('button'), (button) => button.textContent?.trim())))
      .toEqual([['Home', 'Notes', 'Files', 'Projects', 'Music', 'Movies'], ['Home', 'Notes', 'Files', 'Projects', 'Music', 'Movies']]);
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
      .toEqual(['Movies', 'Movies']);
  });

  it('opens the profile menu with Settings and logout actions', () => {
    const logout = vi.spyOn(useAuthStore.getState(), 'logout');
    act(() => root.render(<Shell />));

    const profileButton = host.querySelector<HTMLButtonElement>('button[aria-label="Open profile"]');
    expect(profileButton).not.toBeNull();
    act(() => profileButton?.click());
    expect(host.querySelector('[role="dialog"]')).not.toBeNull();
    const logoutButton = host.querySelector<HTMLButtonElement>('button[aria-label="Log out"]');
    expect(logoutButton).not.toBeNull();
    act(() => logoutButton?.click());
    expect(logout).toHaveBeenCalledOnce();
  });

  it('opens Settings from the profile menu without adding a sixth tab', () => {
    act(() => root.render(<Shell />));
    act(() => host.querySelector<HTMLButtonElement>('button[aria-label="Open profile"]')?.click());
    const settingsButton = [...host.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent?.includes('Settings'));
    act(() => settingsButton?.click());
    expect(host.querySelector('[role="dialog"]')).toBeNull();
    expect(host.querySelector('header h1')?.textContent).toBe('Settings');
  });
});
