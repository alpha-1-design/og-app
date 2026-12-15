import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { NearbyFileRef, NearbyOfferFile } from '../../services/nearby/protocol';
import { getPlatform } from '../runtime';

/** One other phone running OG that the plugin can see right now. */
export interface NearbyPeer {
  /** Stable for one discovery session; the mDNS service name. */
  id: string;
  /** The name the other phone shows, never a model number we invented. */
  name: string;
  host: string;
  port: number;
}

/** What the receiver is asked to approve before any byte moves. */
export interface IncomingOffer {
  sessionId: string;
  senderName: string;
  files: NearbyOfferFile[];
  totalBytes: number;
}

export interface TransferProgress {
  sessionId: string;
  sentBytes: number;
  totalBytes: number;
  filesDone: number;
  totalFiles: number;
  fileName: string;
}

export interface TransferDone {
  sessionId: string;
  filesDone: number;
  totalBytes: number;
  folder: string;
}

export interface TransferFailure {
  sessionId: string;
  message: string;
}

export interface ReceiverReady {
  name: string;
  port: number;
}

interface NativeNearbyTransferPlugin {
  /** Opens the server socket and advertises it on the local network. */
  startReceiver(options: { name: string; code: string }): Promise<ReceiverReady>;
  stopReceiver(): Promise<void>;
  /** Starts looking for other OG apps; results arrive as events. */
  startBrowse(): Promise<void>;
  stopBrowse(): Promise<void>;
  /** Offers files to one peer and waits for their Accept. */
  connect(options: {
    host: string;
    port: number;
    code: string;
    senderName: string;
    files: NearbyFileRef[];
  }): Promise<{ sessionId: string }>;
  accept(options: { sessionId: string }): Promise<void>;
  decline(options: { sessionId: string }): Promise<void>;
  cancel(): Promise<void>;
  addListener(
    eventName: 'peerFound' | 'peerLost',
    listener: (event: { id: string; name?: string; host?: string; port?: number }) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'incomingOffer',
    listener: (event: IncomingOffer) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'transferProgress',
    listener: (event: TransferProgress) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'transferDone',
    listener: (event: TransferDone) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'transferFailed',
    listener: (event: TransferFailure) => void,
  ): Promise<PluginListenerHandle>;
}

const native = registerPlugin<NativeNearbyTransferPlugin>('NearbyTransfer');

function nativeOnly(action: string): Error {
  return new Error(`${action} needs the OG Android app. The web build cannot reach other phones.`);
}

/** True when the running build can actually reach another phone. */
export function isNearbySupported(): boolean {
  return getPlatform().kind === 'capacitor';
}

/**
 * Bridge for nearby phone-to-phone transfer. The native plugin owns the
 * sockets; this layer only names the calls and refuses politely on the web.
 * Every call rejects with a readable message because the UI shows it as-is.
 */
export const nearbyTransfer = {
  isSupported: isNearbySupported,

  async startReceiver(name: string, code: string): Promise<ReceiverReady> {
    if (!isNearbySupported()) throw nativeOnly('Receiving files');
    return native.startReceiver({ name, code });
  },

  async stopReceiver(): Promise<void> {
    if (!isNearbySupported()) return;
    try {
      await native.stopReceiver();
    } catch {
      // Nothing was listening: stopping is already done.
    }
  },

  async startBrowse(): Promise<void> {
    if (!isNearbySupported()) throw nativeOnly('Finding another phone');
    await native.startBrowse();
  },

  async stopBrowse(): Promise<void> {
    if (!isNearbySupported()) return;
    try {
      await native.stopBrowse();
    } catch {
      // Discovery already stopped.
    }
  },

  async connect(options: {
    host: string;
    port: number;
    code: string;
    senderName: string;
    files: NearbyFileRef[];
  }): Promise<string> {
    if (!isNearbySupported()) throw nativeOnly('Sending files');
    if (options.files.length === 0) throw new Error('Choose at least one file to send.');
    const result = await native.connect(options);
    if (!result?.sessionId) throw new Error('The other phone did not answer.');
    return result.sessionId;
  },

  async accept(sessionId: string): Promise<void> {
    if (!isNearbySupported()) throw nativeOnly('Accepting files');
    await native.accept({ sessionId });
  },

  async decline(sessionId: string): Promise<void> {
    if (!isNearbySupported()) throw nativeOnly('Declining files');
    await native.decline({ sessionId });
  },

  async cancel(): Promise<void> {
    if (!isNearbySupported()) return;
    try {
      await native.cancel();
    } catch {
      // The transfer already ended; cancelling twice is harmless.
    }
  },

  async onPeerFound(listener: (peer: NearbyPeer) => void): Promise<() => void> {
    if (!isNearbySupported()) return () => undefined;
    const handle = await native.addListener('peerFound', (event) => {
      if (!event.id || !event.host || !event.port) return;
      listener({ id: event.id, name: event.name?.trim() || 'Another OG', host: event.host, port: event.port });
    });
    return () => void handle.remove();
  },

  async onPeerLost(listener: (id: string) => void): Promise<() => void> {
    if (!isNearbySupported()) return () => undefined;
    const handle = await native.addListener('peerLost', (event) => {
      if (event.id) listener(event.id);
    });
    return () => void handle.remove();
  },

  async onIncomingOffer(listener: (offer: IncomingOffer) => void): Promise<() => void> {
    if (!isNearbySupported()) return () => undefined;
    const handle = await native.addListener('incomingOffer', (event) => {
      if (!event.sessionId) return;
      listener({
        sessionId: event.sessionId,
        senderName: (event.senderName ?? '').trim() || 'Another OG',
        files: Array.isArray(event.files) ? event.files : [],
        totalBytes: Number.isFinite(event.totalBytes) ? event.totalBytes : 0,
      });
    });
    return () => void handle.remove();
  },

  async onProgress(listener: (progress: TransferProgress) => void): Promise<() => void> {
    if (!isNearbySupported()) return () => undefined;
    const handle = await native.addListener('transferProgress', (event) => listener(event));
    return () => void handle.remove();
  },

  async onDone(listener: (done: TransferDone) => void): Promise<() => void> {
    if (!isNearbySupported()) return () => undefined;
    const handle = await native.addListener('transferDone', (event) => listener(event));
    return () => void handle.remove();
  },

  async onFailed(listener: (failure: TransferFailure) => void): Promise<() => void> {
    if (!isNearbySupported()) return () => undefined;
    const handle = await native.addListener('transferFailed', (event) => listener(event));
    return () => void handle.remove();
  },
};
