import { useEffect, useState } from 'react';
import { Clapperboard, FileText, ImageIcon, Music2 } from 'lucide-react';
import type { OgItem } from '../../types/OgItem';
import { getPlatform } from '../../platform/runtime';
import { deviceScanner } from '../../platform/capacitor/deviceScanner';
import { mediaArtwork } from './metadata';
import { generateCoverDataUrl } from '../../services/coverArt';
import { rememberArtwork } from '../../services/artworkPersistence';
import { useAppearanceStore } from '../../store/useAppearanceStore';

interface MediaArtworkProps {
  item: OgItem;
  shape?: 'square' | 'poster' | 'tile' | 'banner';
}

// Bounded on purpose: a library of thousands of screenshots would otherwise
// pin every decoded preview in memory for the rest of the session.
const ARTWORK_CACHE_LIMIT = 160;
const artworkCache = new Map<string, string | null>();
const inFlight = new Map<string, Promise<string | null>>();

/**
 * Android decodes thumbnails off the JS thread but not for free: a grid scroll
 * used to ask for every visible cell at once, and a fast fling could queue a
 * hundred decodes and stall the WebView. Four at a time keeps the grid ahead of
 * the finger without the burst.
 */
const MAX_CONCURRENT_DECODES = 4;
let activeDecodes = 0;
const decodeQueue: Array<() => void> = [];

function scheduleDecode<T>(task: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const run = () => {
      activeDecodes += 1;
      // `Promise.resolve().then` turns a native method that throws synchronously
      // into a normal rejection, so one bad URI cannot stop the queue.
      Promise.resolve()
        .then(task)
        .then(resolve, reject)
        .finally(() => {
          activeDecodes -= 1;
          decodeQueue.shift()?.();
        });
    };
    if (activeDecodes < MAX_CONCURRENT_DECODES) run();
    else decodeQueue.push(run);
  });
}

function cacheArtwork(id: string, value: string | null): void {
  artworkCache.delete(id);
  artworkCache.set(id, value);
  while (artworkCache.size > ARTWORK_CACHE_LIMIT) {
    const oldest = artworkCache.keys().next().value;
    if (oldest === undefined) break;
    artworkCache.delete(oldest);
  }
}

/** True when Android can decode a preview from this item (media, photos, PDFs). */
function supportsDevicePreview(item: OgItem): boolean {
  // Scanned files can arrive without a mime (kind inferred from the filename),
  // so the kind alone still qualifies for a decode attempt.
  if (item.kind === 'image' || item.kind === 'video' || item.kind === 'audio') return true;
  const mime = item.mime ?? '';
  if (/^(audio|video|image)\//.test(mime)) return true;
  return mime === 'application/pdf' || /\.pdf$/i.test(item.title);
}

/** Asks Android for album art, a video frame, a photo preview or a PDF page, once per item. */
async function loadDeviceArtwork(item: OgItem): Promise<string | null> {
  const uri = item.sourcePath;
  if (!uri || getPlatform().kind !== 'capacitor') return null;
  if (!supportsDevicePreview(item)) return null;
  if (artworkCache.has(item.id)) return artworkCache.get(item.id) ?? null;
  const pending = inFlight.get(item.id);
  if (pending) return pending;

  // Audio wants embedded album art first; everything else goes through the
  // thumbnail path, which also frames videos and tolerates non-content URIs.
  // Call inside the promise chain so a missing/older native method becomes a
  // handled miss instead of a synchronous unhandled error.
  const isAudio = item.kind === 'audio' || /^audio\//.test(item.mime ?? '');
  const request = scheduleDecode(() => {
    if (isAudio) {
      return typeof deviceScanner.getArtwork === 'function'
        ? deviceScanner.getArtwork(uri)
        : Promise.resolve(null);
    }
    return typeof deviceScanner.getThumbnail === 'function'
      ? deviceScanner.getThumbnail(uri, item.mime ?? '')
      : Promise.resolve(null);
  })
    .then((result) => {
      cacheArtwork(item.id, result);
      if (result) rememberArtwork(item, result);
      return result;
    })
    .catch(() => {
      cacheArtwork(item.id, null);
      return null;
    })
    .finally(() => inFlight.delete(item.id));

  inFlight.set(item.id, request);
  return request;
}

/** A stable hue per title so items without artwork each get their own calm colour. */
function titleHue(title: string): number {
  let hash = 0;
  for (const char of title) hash = (hash * 31 + char.charCodeAt(0)) % 360;
  return hash;
}

export function MediaArtwork({ item, shape = 'square' }: MediaArtworkProps) {
  const declared = mediaArtwork(item);
  const coverStyle = useAppearanceStore((state) => state.coverStyle);
  const isTile = shape === 'tile';
  const isBanner = shape === 'banner';
  const [deviceArtwork, setDeviceArtwork] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const Icon = item.kind === 'video' ? Clapperboard : item.kind === 'image' ? ImageIcon : item.kind === 'document' ? FileText : Music2;
  const generated = generateCoverDataUrl(item, coverStyle);
  const artwork = declared ?? deviceArtwork ?? generated;
  const hue = titleHue(item.title || item.id);

  useEffect(() => {
    setFailed(false);
    if (declared) {
      setDeviceArtwork(null);
      return;
    }
    let cancelled = false;
    void loadDeviceArtwork(item).then((result) => {
      if (!cancelled && result) setDeviceArtwork(result);
    });
    return () => {
      cancelled = true;
    };
  }, [declared, item]);

  return (
    <div
      className={`relative overflow-hidden rounded-lg bg-[var(--surface-2)] ${
        isBanner ? 'aspect-[4/3]' : isTile ? 'h-32 w-full' : shape === 'poster' ? 'aspect-[2/3]' : 'aspect-square'
      }`}
    >
      {artwork && !failed ? (
        <img
          src={artwork}
          alt=""
          aria-hidden="true"
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={() => setFailed(true)}
          className={`pointer-events-none h-full w-full select-none ${isBanner || (isTile && item.kind === 'document') ? 'object-contain' : 'object-cover'}`}
        />
      ) : (
        <div
          aria-hidden="true"
          className="flex h-full w-full items-center justify-center"
          style={{
            background: `linear-gradient(150deg, hsl(${hue} 30% 34%), hsl(${(hue + 24) % 360} 34% 18%))`,
          }}
        >
          <Icon size={isBanner ? 40 : shape === 'poster' ? 32 : 24} strokeWidth={1.5} className="text-white/75" />
        </div>
      )}
    </div>
  );
}
