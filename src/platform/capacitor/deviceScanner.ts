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

// Formats other gallery and file apps commonly refuse. OG claims them so a
// file scanned with only a generic mime still lands on the right shelf and
// gets a preview attempt; decoding stays the device's job.
const IMAGE_EXTENSIONS = new Set([
  '.avif', '.bmp', '.dng', '.heic', '.heif', '.ico', '.jxl', '.pnm', '.ppm',
  '.tif', '.tiff',
  // Camera RAW containers.
  '.arw', '.cr2', '.nef', '.orf', '.raf', '.rw2',
]);
const VIDEO_EXTENSIONS = new Set([
  '.m4v', '.mkv', '.avi', '.webm', '.mp4', '.mov', '.mpeg', '.mpg', '.3gp',
  '.3g2', '.asf', '.divx', '.f4v', '.flv', '.m2ts', '.mts', '.ogv', '.ts', '.wmv',
]);
const AUDIO_EXTENSIONS = new Set([
  '.flac', '.ogg', '.oga', '.opus', '.wav', '.wave', '.m4a', '.aac', '.mp3', '.aiff',
  '.ac3', '.amr', '.ape', '.au', '.caf', '.dsf', '.dts', '.m4b', '.mka', '.wma', '.wv',
]);

/** Honest mime names for the registry, so details and preview requests carry a real type. */
export const mediaMimeByExtension: Record<string, string> = {
  '.avif': 'image/avif', '.bmp': 'image/bmp', '.dng': 'image/x-adobe-dng', '.heic': 'image/heic',
  '.heif': 'image/heif', '.ico': 'image/x-icon', '.jxl': 'image/jxl', '.pnm': 'image/x-portable-anymap',
  '.ppm': 'image/x-portable-pixmap', '.tif': 'image/tiff', '.tiff': 'image/tiff',
  '.arw': 'image/x-sony-arw', '.cr2': 'image/x-canon-cr2',
  '.nef': 'image/x-nikon-nef', '.orf': 'image/x-olympus-orf', '.raf': 'image/x-fuji-raf',
  '.rw2': 'image/x-panasonic-rw2',
  '.m4v': 'video/x-m4v', '.mkv': 'video/x-matroska', '.avi': 'video/x-msvideo', '.webm': 'video/webm',
  '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.mpeg': 'video/mpeg', '.mpg': 'video/mpeg',
  '.3gp': 'video/3gpp', '.3g2': 'video/3gpp2', '.asf': 'video/x-ms-asf', '.divx': 'video/x-divx',
  '.f4v': 'video/x-f4v', '.flv': 'video/x-flv', '.m2ts': 'video/mp2t', '.mts': 'video/mp2t',
  '.ogv': 'video/ogg', '.ts': 'video/mp2t', '.wmv': 'video/x-ms-wmv',
  '.flac': 'audio/flac', '.ogg': 'audio/ogg', '.oga': 'audio/ogg', '.opus': 'audio/opus',
  '.wav': 'audio/wav', '.wave': 'audio/wav', '.m4a': 'audio/mp4', '.aac': 'audio/aac',
  '.mp3': 'audio/mpeg', '.aiff': 'audio/aiff', '.ac3': 'audio/ac3', '.amr': 'audio/amr',
  '.ape': 'audio/x-ape', '.au': 'audio/basic', '.caf': 'audio/x-caf', '.dsf': 'audio/dsf',
  '.dts': 'audio/vnd.dts', '.m4b': 'audio/mp4', '.mka': 'audio/x-matroska', '.wma': 'audio/x-ms-wma',
  '.wv': 'audio/x-wavpack',
};

export type InferredMediaKind = 'image' | 'audio' | 'video';

const GENERIC_MIMES = new Set([
  '',
  '*/*',
  'application/octet-stream',
  'application/binary',
  'application/unknown',
  'application/x-unknown',
  'binary/octet-stream',
]);

/** Classifies a file the scanner could only tag with a generic mime. */
export function inferGenericMedia(title: string, mime: string): { kind: InferredMediaKind; mime: string } | null {
  const normalizedMime = mime.trim().toLowerCase();
  if (!GENERIC_MIMES.has(normalizedMime) && normalizedMime !== 'application/x-matroska') return null;
  const dot = title.lastIndexOf('.');
  if (dot <= 0) return null;
  const extension = title.slice(dot).toLowerCase();
  const kind = VIDEO_EXTENSIONS.has(extension)
    ? 'video'
    : AUDIO_EXTENSIONS.has(extension)
      ? 'audio'
      : IMAGE_EXTENSIONS.has(extension)
        ? 'image'
        : null;
  return kind ? { kind, mime: mediaMimeByExtension[extension] ?? 'application/octet-stream' } : null;
}

function classifyUnknownItems(items: OgItem[]): OgItem[] {
  return items.map((item) => {
    if (item.kind !== 'document') return item;
    const inferred = inferGenericMedia(item.title, item.mime);
    if (!inferred) return item;
    const mimeWasGeneric = GENERIC_MIMES.has(item.mime.trim().toLowerCase());
    return {
      ...item,
      kind: inferred.kind,
      mime: mimeWasGeneric ? inferred.mime : item.mime,
      metadata: { ...item.metadata, kindInferredFromExtension: true },
    };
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
