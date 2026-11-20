import { beforeEach, describe, expect, it } from 'vitest';
import { handleHardwareBack, registerBackHandler, setRootBack } from '../backNavigation';

describe('handleHardwareBack (Android back button)', () => {
  beforeEach(() => {
    setRootBack(null);
    // Unregister everything from previous cases.
    const unregister = registerBackHandler(() => undefined);
    unregister();
    setRootBack(null);
  });

  it('pops the top-most layer first', () => {
    const calls: string[] = [];
    const outer = registerBackHandler(() => calls.push('outer'));
    registerBackHandler(() => calls.push('inner'));

    expect(handleHardwareBack()).toBe(true);
    expect(calls).toEqual(['inner']);

    handleHardwareBack();
    expect(calls).toEqual(['inner', 'outer']);

    outer();
  });

  it('falls back to the root (module → Home) when no layer is open', () => {
    const calls: string[] = [];
    setRootBack({
      canGoBack: () => true,
      goBack: () => calls.push('root'),
    });
    expect(handleHardwareBack()).toBe(true);
    expect(calls).toEqual(['root']);
    setRootBack(null);
  });

  it('reports false when nothing is left so the caller can exit the app', () => {
    setRootBack({ canGoBack: () => false, goBack: () => undefined });
    expect(handleHardwareBack()).toBe(false);
    setRootBack(null);
  });
});
