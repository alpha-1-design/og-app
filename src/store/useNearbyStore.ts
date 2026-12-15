import { create } from 'zustand';
import type { OgItem } from '../types/OgItem';
import type { NearbyFileRef } from '../services/nearby/protocol';
import { createPairingCode, nearbyBlockReason, normalizeCode } from '../services/nearby/protocol';
import {
  nearbyTransfer,
  isNearbySupported,
  type IncomingOffer,
  type NearbyPeer,
  type TransferFailure,
  type TransferProgress,
} from '../platform/capacitor/nearbyTransfer';

export type NearbyMode = 'send' | 'receive';

export type NearbyPhase =
  | 'idle'
  | 'searching'
  | 'found'
  | 'connected'
  | 'asking'
  | 'transferring'
  | 'done'
  | 'failed';

interface NearbyState {
  open: boolean;
  mode: NearbyMode;
  phase: NearbyPhase;
  /** Files already chosen in Files, carried into the sheet. */
  files: OgItem[];
  peers: NearbyPeer[];
  /** Six digits this phone shows while it receives. */
  code: string;
  /** Six digits the sender types to prove they can see the other screen. */
  typedCode: string;
  displayName: string;
  /** The session this phone started, while it waits for the other side to accept. */
  outboundSessionId: string | null;
  receiverReady: boolean;
  incoming: IncomingOffer | null;
  progress: TransferProgress | null;
  folder: string | null;
  message: string | null;
  error: string | null;
  busy: boolean;
  /** Opens the sheet with files to send (from the Files share action). */
  openSend: (files: OgItem[]) => void;
  openReceive: () => void;
  close: () => Promise<void>;
  setMode: (mode: NearbyMode) => Promise<void>;
  setTypedCode: (value: string) => void;
  setFiles: (files: OgItem[]) => void;
  setDisplayName: (name: string) => void;
  startSearching: () => Promise<void>;
  startReceiving: () => Promise<void>;
  sendTo: (peer: NearbyPeer) => Promise<void>;
  accept: () => Promise<void>;
  decline: () => Promise<void>;
  cancel: () => Promise<void>;
  reset: () => void;
}

/** A readable name for this phone: the profile name when it exists. */
export function nearbyDisplayName(profileName?: string | null): string {
  const clean = (profileName ?? '').trim();
  return clean ? clean.slice(0, 40) : 'This OG';
}

/** Only real device files travel; vault contents and notes stay put. */
export function nearbyFilesFrom(items: OgItem[]): NearbyFileRef[] {
  return items.flatMap((item) => {
    if (!item.sourcePath || nearbyBlockReason(item.flags.vault)) return [];
    return [
      {
        uri: item.sourcePath,
        name: item.title,
        mime: item.mime || 'application/octet-stream',
        size: item.size,
      },
    ];
  });
}

export const nearbyInitialState = {
  open: false,
  mode: 'send' as NearbyMode,
  phase: 'idle' as NearbyPhase,
  files: [] as OgItem[],
  peers: [] as NearbyPeer[],
  code: '',
  typedCode: '',
  displayName: 'This OG',
  outboundSessionId: null as string | null,
  receiverReady: false,
  incoming: null as IncomingOffer | null,
  progress: null as TransferProgress | null,
  folder: null as string | null,
  message: null as string | null,
  error: null as string | null,
  busy: false,
};

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * One live session at a time. The store listens to native events and keeps the
 * screen honest: a failed socket always ends in `failed`, never a spinner.
 */
export const useNearbyStore = create<NearbyState>()((set, get) => {
  let unsubscribe: Array<() => void> = [];
  let wired = false;

  const teardown = async () => {
    for (const stop of unsubscribe) stop();
    unsubscribe = [];
    wired = false;
    await nearbyTransfer.cancel();
    await nearbyTransfer.stopBrowse();
    await nearbyTransfer.stopReceiver();
  };

  /** Subscribes once per sheet session; `teardown` clears it on close. */
  const wire = async () => {
    if (wired || !isNearbySupported()) return;
    wired = true;
    unsubscribe = await Promise.all([
      nearbyTransfer.onPeerFound((peer) =>
        set((state) =>
          state.peers.some((known) => known.id === peer.id)
            ? state
            : {
                peers: [...state.peers, peer],
                phase: state.phase === 'searching' ? 'found' : state.phase,
              },
        ),
      ),
      nearbyTransfer.onPeerLost((id) =>
        set((state) => ({ peers: state.peers.filter((peer) => peer.id !== id) })),
      ),
      nearbyTransfer.onIncomingOffer((incoming) =>
        set({ incoming, phase: 'asking', message: null, error: null }),
      ),
      nearbyTransfer.onProgress((progress) => set({ progress, phase: 'transferring', message: null })),
      nearbyTransfer.onDone((done) =>
        set({
          phase: 'done',
          folder: done.folder,
          progress: null,
          busy: false,
          outboundSessionId: null,
          message: done.filesDone === 1 ? '1 file arrived.' : `${done.filesDone} files arrived.`,
        }),
      ),
      nearbyTransfer.onFailed((failure: TransferFailure) =>
        set({
          phase: 'failed',
          error: failure.message || 'The transfer stopped.',
          progress: null,
          busy: false,
          outboundSessionId: null,
        }),
      ),
    ]);
  };

  return {
    ...nearbyInitialState,

    openSend: (files) => {
      set({ ...nearbyInitialState, open: true, mode: 'send', files, code: createPairingCode() });
      void (async () => {
        await wire();
        await get().startSearching();
      })();
    },

    openReceive: () => {
      set({ ...nearbyInitialState, open: true, mode: 'receive', code: createPairingCode() });
      void (async () => {
        await wire();
        await get().startReceiving();
      })();
    },

    close: async () => {
      set({ ...nearbyInitialState });
      await teardown();
    },

    setMode: async (mode) => {
      const keepCode = get().code || createPairingCode();
      set({
        mode,
        phase: 'idle',
        message: null,
        error: null,
        incoming: null,
        progress: null,
        peers: [],
        receiverReady: false,
        outboundSessionId: null,
        code: keepCode,
      });
      await nearbyTransfer.cancel();
      await nearbyTransfer.stopBrowse();
      await nearbyTransfer.stopReceiver();
      if (mode === 'receive') {
        await get().startReceiving();
        return;
      }
      await get().startSearching();
    },

    setTypedCode: (value) => set({ typedCode: normalizeCode(value) }),
    setFiles: (files) => set({ files }),
    setDisplayName: (name) => set({ displayName: nearbyDisplayName(name) }),

    startSearching: async () => {
      set({ phase: 'searching', error: null, message: null });
      try {
        await nearbyTransfer.startBrowse();
      } catch (error) {
        set({ phase: 'failed', error: messageOf(error) });
      }
    },

    startReceiving: async () => {
      const code = get().code || createPairingCode();
      set({ phase: 'searching', error: null, message: null, code });
      try {
        await wire();
        await nearbyTransfer.stopBrowse();
        const ready = await nearbyTransfer.startReceiver(get().displayName, code);
        set({
          receiverReady: true,
          code,
          phase: 'found',
          message: `Visible as ${ready.name}. Keep this screen open.`,
        });
      } catch (error) {
        set({ phase: 'failed', error: messageOf(error), receiverReady: false });
      }
    },

    sendTo: async (peer) => {
      const state = get();
      const files = nearbyFilesFrom(state.files);
      if (files.length === 0) {
        set({ error: 'Only files stored on this device can be sent.' });
        return;
      }
      if (state.typedCode.length !== 6) {
        set({ error: 'Type the six-digit code shown on the other phone.' });
        return;
      }
      set({ busy: true, error: null, message: null, phase: 'connected' });
      try {
        await nearbyTransfer.stopBrowse();
        const sessionId = await nearbyTransfer.connect({
          host: peer.host,
          port: peer.port,
          code: state.typedCode,
          senderName: state.displayName,
          files,
        });
        set({
          busy: false,
          phase: 'transferring',
          outboundSessionId: sessionId,
          message: `Waiting for ${peer.name} to accept…`,
        });
      } catch (error) {
        set({ busy: false, phase: 'failed', error: messageOf(error) });
      }
    },

    accept: async () => {
      const incoming = get().incoming;
      if (!incoming) return;
      set({ busy: true, error: null });
      try {
        await nearbyTransfer.accept(incoming.sessionId);
        set({ busy: false, phase: 'transferring', message: 'Receiving…' });
      } catch (error) {
        set({ busy: false, phase: 'failed', error: messageOf(error) });
      }
    },

    decline: async () => {
      const incoming = get().incoming;
      set({ incoming: null, phase: 'idle', message: 'Offer declined.' });
      if (!incoming) return;
      try {
        await nearbyTransfer.decline(incoming.sessionId);
      } catch {
        set({ message: 'The sender already stopped.' });
      }
    },

    cancel: async () => {
      set({ phase: 'idle', progress: null, incoming: null, message: 'Transfer cancelled.' });
      await nearbyTransfer.cancel();
      if (get().mode === 'receive') await get().startReceiving();
    },

    reset: () => set({ ...nearbyInitialState }),
  };
});
