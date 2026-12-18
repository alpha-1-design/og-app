import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { beginSystemTrip } from '../../services/auth/autoLock';
import type { OgItem } from '../../types/OgItem';
import { INTERNAL_VOLUME, type StorageVolumeInfo } from '../../types/StorageVolume';
import { normalizeStorageVolumes } from '../../services/storageVolumes';
import { getPlatform } from '../runtime';

/** Result of one trip through Android's folder picker. */
export interface DocumentFolderChoice {
  /** `false` when the user backed out of the picker. */
  cancelled: boolean;
  /** True once Android has persisted read access, new or already known. */
  granted: boolean;
  /** True only when OG had not indexed that folder before. */
  added: boolean;
  folder: string | null;
  label: string | null;
  error: string | null;
}

/** Result of one SAF folder pick for writing copies. */
export interface SaveFolderChoice {
  cancelled: boolean;
  granted: boolean;
  folder: string | null;
  label: string | null;
  error: string | null;
}

interface NativeDeviceScannerPlugin {
  shareFile(options: { uri: string; title: string; mime: string }): Promise<void>;
  shareFiles(options: { uris: string[]; mime: string }): Promise<void>;
  openFile(options: { uri: string; mime: string }): Promise<void>;
  openExternal(options: { url: string }): Promise<void>;
  /** One user-initiated https GET; native fetch sidesteps WebView CORS. */
  httpGet(options: { url: string; maxBytes?: number }): Promise<{ status?: number; contentType?: string; text?: string; base64?: string }>;
  setWallpaper(options: { uri: string; target: string }): Promise<void>;
  setLiveWallpaper(options: { uris: string[] }): Promise<void>;
  scanMedia(): Promise<{ items: OgItem[] }>;
  listStorageVolumes(): Promise<{ volumes?: unknown[] }>;
  chooseDocumentFolder(): Promise<{
    added?: boolean;
    granted?: boolean;
    cancelled?: boolean;
    folder?: string;
    label?: string;
    error?: string;
  }>;
  chooseWritableFolder(): Promise<{
    granted?: boolean;
    cancelled?: boolean;
    folder?: string;
    label?: string;
    error?: string;
  }>;
  copyToFolder(options: {
    folder: string;
    files: Array<{ uri: string; name: string; mime: string }>;
  }): Promise<{ copied?: number; bytes?: number; copiedIndexes?: number[]; errors?: string[] }>;
  scanDocuments(): Promise<{ items: OgItem[]; warnings?: string[] }>;
  hasAllFilesAccess(): Promise<{ granted?: boolean; supported?: boolean }>;
  requestAllFilesAccess(): Promise<{ granted?: boolean; supported?: boolean }>;
  scanAllFiles(): Promise<{ items: OgItem[]; warnings?: string[] }>;
  readArchiveText(options: { uri: string; maxBytes?: number }): Promise<{ entries: { name: string; data: string }[]; truncated?: boolean }>;
  deleteFile(options: { uri: string }): Promise<{ deleted?: boolean }>;
  extractArchive(options: { uri: string }): Promise<{ folder?: string; count?: number; bytes?: number }>;
  requestMediaDelete(options: { uris: string[] }): Promise<{ deleted: boolean; ids: string[] }>;
  saveImage(options: { dataUrl: string; name?: string }): Promise<{ id: string; uri: string; name: string; size: number }>;
  trimVideo(options: { uri: string; startMs: number; endMs: number; name?: string }): Promise<{ id: string; uri: string; name: string; size: number; durationMs: number }>;
  getArtwork(options: { uri: string }): Promise<{ dataUrl: string | null }>;
  getThumbnail(options: { uri: string; mime: string; maxPx?: number }): Promise<{ dataUrl: string | null }>;
  addListener(
    eventName: 'scanProgress' | 'storageVolumesChanged' | 'libraryChanged',
    listener: (event: { phase?: string; count?: number; event?: string; path?: string; action?: string; source?: string }) => void,
  ): Promise<PluginListenerHandle>;
}

interface DeviceScannerPlugin {
  shareFile(uri: string, title: string, mime: string): Promise<void>;
  /** Shares several files at once through its own chooser. */
  shareFiles(uris: string[], mime: string): Promise<void>;
  openFile(uri: string, mime: string): Promise<void>;
  /** Opens an http(s) link in the system browser. */
  openExternal(url: string): Promise<void>;
  /** Fetches JSON as text (cover and lyrics lookup). https only. */
  httpGetText(url: string, maxBytes?: number): Promise<string>;
  /** Downloads an image as a data URL; used to save picked cover art. */
  httpGetImage(url: string): Promise<string>;
  /** Writes a photo to the home screen, lock screen or both. */
  setWallpaper(uri: string, target: 'home' | 'lock' | 'both'): Promise<void>;
  /** Copies photos into an OG slideshow and opens Android's live wallpaper preview. */
  setLiveWallpaper(uris: string[]): Promise<void>;
  scanMedia(): Promise<{ items: OgItem[] }>;
  /** Friendly device storage locations; never raw UUIDs as labels. */
  listStorageVolumes(): Promise<StorageVolumeInfo[]>;
  chooseDocumentFolder(): Promise<DocumentFolderChoice>;
  /** SAF folder picker that requests persistent write access for copies. */
  chooseWritableFolder(): Promise<SaveFolderChoice>;
  /** Copies device files into that folder; originals are never removed. */
  copyToFolder(
    files: Array<{ uri: string; name: string; mime: string }>,
    folder: string,
  ): Promise<{ copied: number; bytes: number; copiedIndexes: number[]; errors: string[] }>;
  /** Every readable file in the granted folders, plus why some were skipped. */
  scanDocuments(): Promise<{ items: OgItem[]; warnings: string[] }>;
  /** True when Android's "All files access" is granted (Android 11+). */
  hasAllFilesAccess(): Promise<boolean>;
  /** Opens Android's All files access screen; resolves true once it is granted. */
  requestAllFilesAccess(): Promise<boolean>;
  /** Every file on shared storage, found by walking the filesystem. */
  scanAllFiles(): Promise<{ items: OgItem[]; warnings: string[] }>;
  /** Text entries of a ZIP/EPUB, base64 per entry. */
  readArchiveText(uri: string, maxBytes?: number): Promise<{ entries: { name: string; data: string }[]; truncated: boolean }>;
  /** Deletes a scanned file from shared storage (not gallery media). */
  deleteFile(uri: string): Promise<boolean>;
  /** Extracts a ZIP next to the archive (or Downloads/OG for SAF files). */
  extractArchive(uri: string): Promise<{ folder: string; count: number; bytes: number }>;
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
  /** Android SD-card mount/unmount notices; returns an unsubscribe. */
  onStorageVolumesChanged(listener: (event: { event: 'mounted' | 'unmounted'; path: string }) => void): () => void;
  /** MediaStore changed (a file landed or was removed); returns an unsubscribe. */
  onLibraryChanged(listener: () => void): () => void;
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

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];
}

const ARCHIVE_EXTENSIONS = /\.(zip|rar|7z|tar|gz|tgz|bz2|xz)$/i;

/** Archive names are indexed as archives even when Android reports a generic MIME. */
export function isArchiveName(title: string): boolean {
  return ARCHIVE_EXTENSIONS.test(title);
}

function classifyUnknownItems(items: OgItem[]): OgItem[] {
  return items.map((item) => {
    if (item.kind !== 'document') return item;
    if (isArchiveName(item.title)) {
      return {
        ...item,
        kind: 'archive',
        mime: item.mime && !GENERIC_MIMES.has(item.mime.trim().toLowerCase())
          ? item.mime
          : 'application/octet-stream',
        metadata: { ...item.metadata, kindInferredFromExtension: true },
      };
    }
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
  async listStorageVolumes() {
    if (getPlatform().kind !== 'capacitor') return [INTERNAL_VOLUME];
    try {
      const result = await nativeDeviceScanner.listStorageVolumes();
      return normalizeStorageVolumes(result);
    } catch {
      // An older native build without the method still gets an honest internal chip.
      return [INTERNAL_VOLUME];
    }
  },
  async chooseDocumentFolder() {
    // Android hides the WebView while the picker is open; without a trip the
    // return from a slow browse relocks the app and orphans the grant.
    const endTrip = beginSystemTrip();
    try {
      const result = await nativeDeviceScanner.chooseDocumentFolder();
      return {
        cancelled: result.cancelled === true,
        granted: result.granted === true,
        added: result.added === true,
        folder: result.folder ?? null,
        label: result.label ?? null,
        error: result.error ?? null,
      };
    } finally {
      endTrip();
    }
  },
  async chooseWritableFolder() {
    const endTrip = beginSystemTrip();
    try {
      const result = await nativeDeviceScanner.chooseWritableFolder();
      return {
        cancelled: result.cancelled === true,
        granted: result.granted === true,
        folder: result.folder ?? null,
        label: result.label ?? null,
        error: result.error ?? null,
      };
    } finally {
      endTrip();
    }
  },
  async copyToFolder(files, folder) {
    if (!folder.startsWith('content://')) throw new Error('Choose a writable folder first.');
    const readable = files.filter((file) =>
      file.uri.startsWith('content://') || file.uri.startsWith('file://') || file.uri.startsWith('/'));
    if (readable.length === 0) throw new Error('These files have no readable device location.');
    const result = await nativeDeviceScanner.copyToFolder({ folder, files: readable });
    return {
      copied: Number(result.copied ?? 0),
      bytes: Number(result.bytes ?? 0),
      copiedIndexes: Array.isArray(result.copiedIndexes)
        ? result.copiedIndexes.filter((index): index is number => Number.isInteger(index))
        : [],
      errors: Array.isArray(result.errors) ? result.errors.filter((error) => typeof error === 'string') : [],
    };
  },
  async scanDocuments() {
    const result = await nativeDeviceScanner.scanDocuments();
    return { items: classifyUnknownItems(result.items), warnings: stringList(result.warnings) };
  },
  async hasAllFilesAccess() {
    if (getPlatform().kind !== 'capacitor') return false;
    try {
      const result = await nativeDeviceScanner.hasAllFilesAccess();
      return result.granted === true;
    } catch {
      return false;
    }
  },
  async requestAllFilesAccess() {
    if (getPlatform().kind !== 'capacitor') return false;
    // The Android settings screen sits in front of the app; the lock must not fire behind it.
    const endTrip = beginSystemTrip();
    try {
      const result = await nativeDeviceScanner.requestAllFilesAccess();
      return result.granted === true;
    } finally {
      endTrip();
    }
  },
  async scanAllFiles() {
    const result = await nativeDeviceScanner.scanAllFiles();
    return { items: classifyUnknownItems(result.items), warnings: stringList(result.warnings) };
  },
  async readArchiveText(uri, maxBytes) {
    const result = await nativeDeviceScanner.readArchiveText({ uri, maxBytes });
    return {
      entries: Array.isArray(result.entries)
        ? result.entries.filter((entry) => typeof entry?.name === 'string' && typeof entry?.data === 'string')
        : [],
      truncated: result.truncated === true,
    };
  },
  async deleteFile(uri) {
    const result = await nativeDeviceScanner.deleteFile({ uri });
    return result.deleted === true;
  },
  async extractArchive(uri) {
    const result = await nativeDeviceScanner.extractArchive({ uri });
    return {
      folder: typeof result.folder === 'string' ? result.folder : '',
      count: Number(result.count ?? 0),
      bytes: Number(result.bytes ?? 0),
    };
  },
  async requestMediaDelete(options) {
    // The delete confirmation is another Android-owned dialog; keep the lock
    // out of the round-trip so the flow completes in place.
    const endTrip = beginSystemTrip();
    try {
      return await nativeDeviceScanner.requestMediaDelete(options);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause);
      if (/confirmation|MediaStore|system photo|Android 11/i.test(message)) {
        throw new Error("Couldn't open Android's confirmation. Nothing was deleted.");
      }
      throw cause;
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
  /** Hands an http(s) link to Android's browser; OG never fetches it itself. */
  async openExternal(url: string): Promise<void> {
    if (!/^https?:\/\//i.test(url)) throw new Error('Only web links can be opened in the browser.');
    await nativeDeviceScanner.openExternal({ url });
  },

  async httpGetText(url: string, maxBytes = 1_500_000): Promise<string> {
    if (!/^https:\/\//i.test(url)) throw new Error('Online lookups use https only.');
    const result = await nativeDeviceScanner.httpGet({ url, maxBytes });
    if (typeof result.text !== 'string') throw new Error('The lookup service did not answer with text.');
    return result.text;
  },
  async httpGetImage(url: string): Promise<string> {
    if (!/^https:\/\//i.test(url)) throw new Error('Cover art must come from an https link.');
    const result = await nativeDeviceScanner.httpGet({ url, maxBytes: 8_000_000 });
    const mime = typeof result.contentType === 'string' && result.contentType.startsWith('image/') ? result.contentType : 'image/jpeg';
    if (typeof result.base64 !== 'string' || !result.base64) throw new Error('The image could not be downloaded.');
    return `data:${mime};base64,${result.base64}`;
  },

  async openFile(uri: string, mime: string): Promise<void> {
    if (!uri.startsWith('content://')) throw new Error('Opening a device file requires a readable content:// URI.');
    await nativeDeviceScanner.openFile({ uri, mime });
  },
  async shareFiles(uris: string[], mime: string): Promise<void> {
    const readable = uris.filter((uri) => uri.startsWith('content://'));
    if (readable.length === 0) throw new Error('Android sharing requires readable device files.');
    await nativeDeviceScanner.shareFiles({ uris: readable, mime: mime || '*/*' });
  },
  async setWallpaper(uri: string, target: 'home' | 'lock' | 'both'): Promise<void> {
    if (getPlatform().kind !== 'capacitor') throw new Error('Changing the wallpaper needs the Android app.');
    if (!uri.startsWith('content://') && !uri.startsWith('file://')) {
      throw new Error('This photo has no readable device location.');
    }
    // WallpaperManager can take a moment with a large photo; keep the app lock out.
    const endTrip = beginSystemTrip();
    try {
      await nativeDeviceScanner.setWallpaper({ uri, target });
    } finally {
      endTrip();
    }
  },
  async setLiveWallpaper(uris: string[]): Promise<void> {
    if (getPlatform().kind !== 'capacitor') throw new Error('Changing the wallpaper needs the Android app.');
    const readable = uris.filter((uri) => uri.startsWith('content://') || uri.startsWith('file://')).slice(0, 24);
    if (readable.length === 0) throw new Error('Choose at least one photo with a readable device location.');
    // Android's live wallpaper preview takes over the screen until the user decides.
    const endTrip = beginSystemTrip();
    try {
      await nativeDeviceScanner.setLiveWallpaper({ uris: readable });
    } finally {
      endTrip();
    }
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
  onStorageVolumesChanged(listener: (event: { event: 'mounted' | 'unmounted'; path: string }) => void): () => void {
    let handle: PluginListenerHandle | null = null;
    let active = true;
    void nativeDeviceScanner
      .addListener('storageVolumesChanged', (nativeEvent) => {
        if (!active) return;
        const event = nativeEvent.event === 'mounted' ? 'mounted' : 'unmounted';
        listener({
          event,
          path: typeof nativeEvent.path === 'string' ? nativeEvent.path : '',
        });
      })
      .then((registered) => {
        handle = registered;
        if (!active) void registered.remove();
      })
      .catch(() => {
        // Older native builds simply have no hot-plug events.
      });
    return () => {
      active = false;
      void handle?.remove();
    };
  },
  onLibraryChanged(listener: () => void): () => void {
    let handle: PluginListenerHandle | null = null;
    let active = true;
    void nativeDeviceScanner
      .addListener('libraryChanged', () => {
        if (active) listener();
      })
      .then((registered) => {
        handle = registered;
        if (!active) void registered.remove();
      })
      .catch(() => {
        // Older native builds simply have no MediaStore observer.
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
