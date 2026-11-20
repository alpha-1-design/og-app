import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { beginSystemTrip } from '../../services/auth/autoLock';
import type { OgItem } from '../../types/OgItem';

interface NativeDeviceScannerPlugin {
  shareFile(options: { uri: string; title: string; mime: string }): Promise<void>;
  openFile(options: { uri: string; mime: string }): Promise<void>;
  scanMedia(): Promise<{ items: OgItem[] }>;
  chooseDocumentFolder(): Promise<{ added: boolean }>;
  scanDocuments(): Promise<{ items: OgItem[] }>;
  requestMediaDelete(options: { uris: string[] }): Promise<{ deleted: boolean; ids: string[] }>;
  saveImage(options: { dataUrl: string; name?: string }): Promise<{ id: string; uri: string; name: string; size: number }>;
  trimVideo(options: { uri: string; startMs: number; endMs: number; name?: string }): Promise<{ id: string; uri: string; name: string; size: number; durationMs: number }>;
  getArtwork(options: { uri: string }): Promise<{ dataUrl: string | null }>;
  getThumbnail(options: { uri: string; mime: string; maxPx?: number }): Promise<{ dataUrl: string | null }>;
  addListener(
    eventName: 'scanProgress',
    listener: (event: { phase?: string; count?: number }) => void,
  ): Promise<PluginListenerHandle>;
}

interface DeviceScannerPlugin {
  shareFile(uri: string, title: string, mime: string): Promise<void>;
  openFile(uri: string, mime: string): Promise<void>;
  scanMedia(): Promise<{ items: OgItem[] }>;
  chooseDocumentFolder(): Promise<{ added: boolean }>;
  scanDocuments(): Promise<{ items: OgItem[] }>;
  requestMediaDelete(options: { uris: string[] }): Promise<{ deleted: boolean; ids: string[] }>;
  /** Writes an edited photo copy into Pictures/OG and returns its MediaStore location. */
  saveImage(dataUrl: string, name?: string): Promise<{ id: string; uri: string; name: string; size: number }>;
  /** Remuxes a slice of a device video into Movies/OG; no re-encode. */
  trimVideo(uri: string, startMs: number, endMs: number, name?: string): Promise<{ id: string; uri: string; name: string; size: number; durationMs: number }>;
  getArtwork(uri: string): Promise<string | null>;
  /** `maxPx` picks the decode size: 512 for tiles, larger for the photo viewer. */
  getThumbnail(uri: string, mime: string, maxPx?: number): Promise<string | null>;
  /** Live count of indexed items while a scan runs; returns an unsubscribe. */
  onScanProgress(listener: (progress: { phase: string; count: number }) => void): () => void;
}

const VIDEO_EXTENSIONS = new Set(['.m4v', '.mkv', '.avi', '.webm', '.mp4', '.mov', '.mpeg', '.mpg', '.3gp']);
const AUDIO_EXTENSIONS = new Set(['.flac', '.ogg', '.oga', '.opus', '.wav', '.wave', '.m4a', '.aac', '.mp3', '.aiff']);
const GENERIC_MIMES = new Set([
  '',
  '*/*',
  'application/octet-stream',
  'application/binary',
  'application/unknown',
  'application/x-unknown',
  'binary/octet-stream',
]);

export function inferGenericMediaKind(title: string, mime: string): 'audio' | 'video' | null {
  const normalizedMime = mime.trim().toLowerCase();
  if (!GENERIC_MIMES.has(normalizedMime) && normalizedMime !== 'application/x-matroska') return null;
  const extension = title.slice(title.lastIndexOf('.')).toLowerCase();
  if (VIDEO_EXTENSIONS.has(extension)) return 'video';
  if (AUDIO_EXTENSIONS.has(extension)) return 'audio';
  return null;
}

function classifyUnknownItems(items: OgItem[]): OgItem[] {
  return items.map((item) => {
    if (item.kind !== 'document') return item;
    const inferredKind = inferGenericMediaKind(item.title, item.mime);
    return inferredKind
      ? { ...item, kind: inferredKind, metadata: { ...item.metadata, kindInferredFromExtension: true } }
      : item;
  });
}

const nativeDeviceScanner = registerPlugin<NativeDeviceScannerPlugin>('DeviceScanner');

export const deviceScanner: DeviceScannerPlugin = {
  async scanMedia() {
    const result = await nativeDeviceScanner.scanMedia();
    return { ...result, items: classifyUnknownItems(result.items) };
  },
  async chooseDocumentFolder() {
    // Android hides the WebView while the picker is open; without a trip the
    // return from a slow browse relocks the app and orphans the grant.
    const endTrip = beginSystemTrip();
    try {
      return await nativeDeviceScanner.chooseDocumentFolder();
    } finally {
      endTrip();
    }
  },
  async scanDocuments() {
    const result = await nativeDeviceScanner.scanDocuments();
    return { ...result, items: classifyUnknownItems(result.items) };
  },
  async requestMediaDelete(options) {
    // The delete confirmation is another Android-owned dialog; keep the lock
    // out of the round-trip so the flow completes in place.
    const endTrip = beginSystemTrip();
    try {
      return await nativeDeviceScanner.requestMediaDelete(options);
    } finally {
      endTrip();
    }
  },
  async saveImage(dataUrl: string, name?: string) {
    if (!dataUrl.startsWith('data:image/')) throw new Error('The edited photo must be an image payload.');
    return nativeDeviceScanner.saveImage({ dataUrl, ...(name ? { name } : {}) });
  },
  async trimVideo(uri: string, startMs: number, endMs: number, name?: string) {
    if (!uri.startsWith('content://')) throw new Error('Trimming requires a readable device video.');
    return nativeDeviceScanner.trimVideo({ uri, startMs, endMs, ...(name ? { name } : {}) });
  },
  async shareFile(uri: string, title: string, mime: string): Promise<void> {
    if (!uri.startsWith('content://')) throw new Error('Android sharing requires a readable device file URI.');
    await nativeDeviceScanner.shareFile({ uri, title, mime });
  },
  async openFile(uri: string, mime: string): Promise<void> {
    if (!uri.startsWith('content://')) throw new Error('Opening a device file requires a readable content:// URI.');
    await nativeDeviceScanner.openFile({ uri, mime });
  },
  onScanProgress(listener: (progress: { phase: string; count: number }) => void): () => void {
    let handle: PluginListenerHandle | null = null;
    let active = true;
    void nativeDeviceScanner
      .addListener('scanProgress', (event: { phase?: string; count?: number }) => {
        if (!active) return;
        listener({ phase: typeof event.phase === 'string' ? event.phase : 'media', count: Number(event.count) || 0 });
      })
      .then((registered) => {
        handle = registered;
        if (!active) void registered.remove();
      })
      .catch(() => {
        // Progress is a nicety: a device without the event still scans fine.
      });
    return () => {
      active = false;
      void handle?.remove();
    };
  },
  async getArtwork(uri: string): Promise<string | null> {
    try {
      const { dataUrl } = await nativeDeviceScanner.getArtwork({ uri });
      return typeof dataUrl === 'string' && dataUrl.startsWith('data:image/') ? dataUrl : null;
    } catch {
      return null;
    }
  },
  async getThumbnail(uri: string, mime: string, maxPx?: number): Promise<string | null> {
    try {
      const { dataUrl } = await nativeDeviceScanner.getThumbnail({ uri, mime, ...(maxPx ? { maxPx } : {}) });
      return typeof dataUrl === 'string' && dataUrl.startsWith('data:image/') ? dataUrl : null;
    } catch {
      return null;
    }
  },
};

/** Strips a media file extension so library titles never read like file names. */
export function displayMediaTitle(title: string): string {
  return title.replace(/\.(mp3|m4a|aac|flac|ogg|oga|opus|wav|wave|aiff|mp4|m4v|mkv|avi|webm|mov|mpeg|mpg|3gp)$/i, '').trim();
}
