import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, click, findButton, render } from '../../test/reactHarness';
import { WelcomeBack } from '../WelcomeBack';
import {
  HAS_LAUNCHED_KEY,
  getGreeting,
  hasLaunchedBefore,
  markLaunched,
} from '../../services/welcomeBackState';

describe('WelcomeBack', () => {
  beforeEach(() => {
    localStorage.removeItem(HAS_LAUNCHED_KEY);
  });

  afterEach(() => {
    cleanup();
    localStorage.removeItem(HAS_LAUNCHED_KEY);
  });

  it('does not appear on the first run when the launch flag is absent', () => {
    expect(hasLaunchedBefore()).toBe(false);
    render(<WelcomeBack displayName="Ada" />);
    expect(document.querySelector('[role="status"]')).toBeNull();
  });

  it('appears on a returning launch once the flag is set', () => {
    markLaunched();
    expect(hasLaunchedBefore()).toBe(true);
    expect(localStorage.getItem(HAS_LAUNCHED_KEY)).toBe('1');

    const container = render(<WelcomeBack />);
    const greeting = document.querySelector('[role="status"]');
    expect(greeting).not.toBeNull();
    expect(greeting?.textContent).toMatch(/welcome back\.$/);
    expect(container.textContent).toContain('welcome back');
  });

  it('greets by time of day and includes the display name when available', () => {
    expect(getGreeting(new Date(2026, 0, 1, 8))).toBe('Good morning');
    expect(getGreeting(new Date(2026, 0, 1, 13))).toBe('Good afternoon');
    expect(getGreeting(new Date(2026, 0, 1, 20))).toBe('Good evening');

    markLaunched();
    render(<WelcomeBack displayName="  Ada  " />);
    expect(document.querySelector('[role="status"]')?.textContent).toContain('welcome back, Ada.');
  });

  it('can be dismissed', () => {
    markLaunched();
    render(<WelcomeBack />);
    const dismiss = findButton(document, 'Dismiss welcome message');
    expect(dismiss).not.toBeNull();
    click(dismiss);
    expect(document.querySelector('[role="status"]')).toBeNull();
  });
});
