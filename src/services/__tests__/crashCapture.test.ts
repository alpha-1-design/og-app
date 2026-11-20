import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { clearCrashes, installCrashCapture, readCrashes, recordCrash } from '../crashCapture';

let stopCapture: (() => void) | undefined;

beforeEach(() => {
  localStorage.clear();
  clearCrashes();
  stopCapture = installCrashCapture();
});

afterEach(() => {
  stopCapture?.();
  stopCapture = undefined;
});

describe('crash capture', () => {
  it('records window errors with their stack', () => {
    const error = new Error('boom');
    window.dispatchEvent(new ErrorEvent('error', { message: 'boom', error }));

    const crashes = readCrashes();
    expect(crashes).toHaveLength(1);
    expect(crashes[0].kind).toBe('window');
    expect(crashes[0].message).toBe('boom');
    expect(crashes[0].stack).toContain('boom');
  });

  it('records unhandled rejections', () => {
    window.dispatchEvent(new Event('unhandledrejection'));

    const crashes = readCrashes();
    expect(crashes).toHaveLength(1);
    expect(crashes[0].kind).toBe('promise');
    expect(crashes[0].message).toBe('Unhandled promise rejection');
  });

  it('keeps only the newest entries', () => {
    for (let i = 0; i < 15; i += 1) recordCrash({ kind: 'window', message: `crash ${i}` });

    const crashes = readCrashes();
    expect(crashes).toHaveLength(12);
    expect(crashes[0].message).toBe('crash 3');
    expect(crashes[crashes.length - 1].message).toBe('crash 14');
  });

  it('trims oversized messages and stacks', () => {
    recordCrash({ kind: 'window', message: 'x'.repeat(400), stack: 'y'.repeat(2000) });

    const [crash] = readCrashes();
    expect(crash.message).toHaveLength(300);
    expect(crash.stack).toHaveLength(1200);
  });

  it('survives a second install attempt without double-recording', () => {
    installCrashCapture();

    window.dispatchEvent(new ErrorEvent('error', { message: 'once', error: new Error('once') }));
    expect(readCrashes()).toHaveLength(1);
  });

  it('clears the log', () => {
    recordCrash({ kind: 'window', message: 'gone' });
    clearCrashes();
    expect(readCrashes()).toHaveLength(0);
  });
});
