import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OgItem } from '../../../types/OgItem';

const mocks = vi.hoisted(() => ({
  connect: vi.fn(async () => ({ sessionId: 'session-1', ok: true })),
  stopBrowse: vi.fn(async () => undefined),
  isNearbySupported: vi.fn(() => true),
}));

vi.mock('../../../services/backNavigation', () => ({
  useBackClose: () => undefined,
}));

vi.mock('../../../store/useProfileStore', () => ({
  useProfileStore: <T,>(selector: (state: { profile: { displayName: string } }) => T): T =>
    selector({ profile: { displayName: 'Pixel' } }),
}));

vi.mock('../../../platform/capacitor/nearbyTransfer', () => ({
  isNearbySupported: mocks.isNearbySupported,
  nearbyTransfer: {
    connect: mocks.connect,
    stopBrowse: mocks.stopBrowse,
    cancel: vi.fn(async () => undefined),
    stopReceiver: vi.fn(async () => undefined),
    startBrowse: vi.fn(async () => undefined),
    startReceiver: vi.fn(async () => ({ name: 'Pixel', port: 5000 })),
    accept: vi.fn(async () => undefined),
    decline: vi.fn(async () => undefined),
    onPeerFound: vi.fn(async () => () => undefined),
    onPeerLost: vi.fn(async () => () => undefined),
    onIncomingOffer: vi.fn(async () => () => undefined),
    onProgress: vi.fn(async () => () => undefined),
    onDone: vi.fn(async () => () => undefined),
    onFailed: vi.fn(async () => () => undefined),
  },
}));

import { NearbyPanel } from '../NearbyPanel';
import { nearbyInitialState, useNearbyStore } from '../../../store/useNearbyStore';

const photo: OgItem = {
  id: 'photo-1',
  kind: 'image',
  title: 'sunset.jpg',
  mime: 'image/jpeg',
  size: 2048,
  blobKey: null,
  sourceDevice: 'device',
  createdAt: 0,
  modifiedAt: 0,
  tags: [],
  collections: [],
  flags: { pinned: false, hidden: false, vault: false },
  metadata: {},
  sourcePath: 'content://media/1',
};

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  useNearbyStore.setState({ ...nearbyInitialState });
  mocks.connect.mockClear();
  mocks.stopBrowse.mockClear();
  mocks.isNearbySupported.mockReturnValue(true);
});

describe('NearbyPanel', () => {
  it('shows the receive code and says to keep the screen open', () => {
    useNearbyStore.setState({
      ...nearbyInitialState,
      open: true,
      mode: 'receive',
      phase: 'found',
      code: '123456',
      displayName: 'Pixel',
    });
    act(() => root.render(<NearbyPanel />));
    const text = document.body.textContent ?? '';
    expect(text).toContain('123456');
    expect(text).toContain('Keep this screen open');
    expect(text).toContain('Your code');
  });

  it('lists the chosen files and the phones it found', () => {
    useNearbyStore.setState({
      ...nearbyInitialState,
      open: true,
      mode: 'send',
      phase: 'found',
      files: [photo],
      peers: [{ id: 'og-pixel', name: 'Pixel', host: '192.168.1.5', port: 4321 }],
      code: '123456',
      typedCode: '123456',
      displayName: 'Pixel',
    });
    act(() => root.render(<NearbyPanel />));
    const text = document.body.textContent ?? '';
    expect(text).toContain('sunset.jpg');
    expect(text).toContain('2.0 KB');
    expect(text).toContain('Pixel');
  });

  it('does not start a send before the six-digit code is complete', () => {
    useNearbyStore.setState({
      ...nearbyInitialState,
      open: true,
      mode: 'send',
      phase: 'found',
      files: [photo],
      peers: [{ id: 'og-pixel', name: 'Pixel', host: '192.168.1.5', port: 4321 }],
      displayName: 'Pixel',
      typedCode: '12',
    });
    act(() => root.render(<NearbyPanel />));
    const button = Array.from(document.querySelectorAll('button')).find(
      (candidate) => candidate.textContent?.includes('Pixel') && candidate.closest('li'),
    );
    expect(button).toBeDefined();
    expect(button?.hasAttribute('disabled')).toBe(true);
    expect(mocks.connect).not.toHaveBeenCalled();
  });

  it('explains that the browser build cannot reach another phone', () => {
    mocks.isNearbySupported.mockReturnValue(false);
    useNearbyStore.setState({ ...nearbyInitialState, open: true, mode: 'send' });
    act(() => root.render(<NearbyPanel />));
    expect(document.body.textContent ?? '').toContain('Nearby needs the OG Android app');
  });

  it('renders nothing while the sheet is closed', () => {
    act(() => root.render(<NearbyPanel />));
    expect(document.querySelector('[data-modal-sheet="true"]')).toBeNull();
  });
});
