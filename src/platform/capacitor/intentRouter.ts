import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { getPlatform } from '../runtime';
import type { OgItem } from '../../types/OgItem';

export interface IncomingMedia {
  /** VIEW (an app or file manager opened the file) or SEND (a messenger shared it). */
  action: 'view' | 'send';
  uri: string;
  mime: string;
  title: string;
}

interface IncomingMediaPayload {
  action: string;
  uri: string | null;
  mime: string;
  title: string;
}

interface NativeIntentRouterPlugin {
  getIncomingMedia(): Promise<IncomingMediaPayload>;
  addListener(
    eventName: 'incomingMedia',
    listener: (event: IncomingMediaPayload) => void,
  ): Promise<PluginListenerHandle>;
}

const nativeIntentRouter = registerPlugin<NativeIntentRouterPlugin>('IntentRouter');

/** The matroska container is tagged application/x-matroska by some file managers. */
const VIDEO_ALIASES = new Set(['application/x-matroska']);

/** Documents OG can actually render in-app: PDF, EPUB and plain text. */
export function isReadableDocumentMime(mime: string): boolean {
  const normalized = mime.trim().toLowerCase();
  return (
    normalized === 'application/pdf' ||
    normalized === 'application/epub+zip' ||
    normalized.startsWith('text/')
  );
}

/** The kinds OG can actually route an incoming file to (null = not claimable). */
export function kindForMime(mime: string): 'image' | 'video' | 'audio' | 'document' | null {
  const normalized = mime.trim().toLowerCase();
  if (normalized.startsWith('image/')) return 'image';
  if (normalized.startsWith('video/') || VIDEO_ALIASES.has(normalized)) return 'video';
  if (normalized.startsWith('audio/')) return 'audio';
  if (isReadableDocumentMime(normalized)) return 'document';
  return null;
}

function normalize(payload: IncomingMediaPayload): IncomingMedia | null {
  const mime = (payload.mime ?? '').trim().toLowerCase();
  if (!payload.uri) return null;
  const routable =
    mime.startsWith('image/') || mime.startsWith('video/') || mime.startsWith('audio/')
      || VIDEO_ALIASES.has(mime) || isReadableDocumentMime(mime);
  if (!routable) return null;
  return {
    action: payload.action === 'android.intent.action.SEND' ? 'send' : 'view',
    uri: payload.uri,
    mime: mime || 'application/octet-stream',
    title: (payload.title ?? '').trim(),
  };
}

/**
 * Bridge for media other apps hand to OG ("Open with" and share intents).
 * The manifest claims image/*, video/*, audio/*, matroska and the documents
 * OG renders (PDF, EPUB, text); anything else is ignored so OG never promises
 * a viewer it does not have.
 */
export const intentRouter = {
  /** The intent that started the app, if it carried media (cold start). */
  async consumeIncomingMedia(): Promise<IncomingMedia | null> {
    if (getPlatform().kind !== 'capacitor') return null;
    try {
      return normalize(await nativeIntentRouter.getIncomingMedia());
    } catch {
      return null;
    }
  },
  /** Media opened while the app is already running (warm start). */
  onIncomingMedia(listener: (media: IncomingMedia) => void): () => void {
    if (getPlatform().kind !== 'capacitor') return () => undefined;
    let handle: PluginListenerHandle | undefined;
    void nativeIntentRouter
      .addListener('incomingMedia', (event) => {
        const media = normalize(event);
        if (media) listener(media);
      })
      .then((registered) => {
        handle = registered;
      })
      .catch(() => undefined);
    return () => {
      void handle?.remove();
    };
  },
};

/** A stand-in item so shared media flows through the same viewers as library files. */
export function incomingItem(media: IncomingMedia, kind: 'image' | 'video' | 'audio' | 'document'): OgItem {
  const name = media.title || 'Shared media';
  return {
    id: `incoming-${media.uri}`,
    kind,
    title: name,
    mime: media.mime,
    size: 0,
    blobKey: null,
    sourceDevice: 'external',
    createdAt: 0,
    modifiedAt: 0,
    tags: [],
    collections: [],
    flags: { pinned: false, hidden: false, vault: false },
    metadata: {},
    sourcePath: media.uri,
  };
}
