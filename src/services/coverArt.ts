import type { OgItem } from '../types/OgItem';
import { mediaArtwork } from '../modules/media/metadata';

function hash(value: string): number {
  let result = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    result ^= value.charCodeAt(index);
    result = Math.imul(result, 16777619);
  }
  return Math.abs(result >>> 0);
}

function escapeXml(value: string): string {
  return value.replace(/[<>&"']/g, (char) => ({
    '<': '&lt;',
    '>': '&gt;',
    '&': '&amp;',
    '"': '&quot;',
    "'": '&apos;',
  })[char] ?? char);
}

function initials(title: string): string {
  const words = title.replace(/[^\p{L}\p{N}\s-]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'OG';
  if (words.length === 1) return words[0].slice(0, 2).toLocaleUpperCase();
  return `${words[0][0]}${words[words.length - 1][0]}`.toLocaleUpperCase();
}

/** Deterministic, local cover art for items that arrive without any artwork. */
export function generateCoverSvg(item: OgItem): string {
  const seed = `${item.id}|${item.title}|${item.metadata.artist ?? ''}`;
  const value = hash(seed);
  const hue = value % 360;
  const second = (hue + 42 + (value % 38)) % 360;
  const third = (hue + 200) % 360;
  const angle = value % 180;
  const label = escapeXml(initials(item.title || 'OG'));
  const title = escapeXml((item.title || 'Untitled').slice(0, 28));
  const offset = 150 + (value % 130);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1" gradientTransform="rotate(${angle} .5 .5)">
      <stop offset="0" stop-color="hsl(${hue} 62% 28%)"/>
      <stop offset="0.55" stop-color="hsl(${second} 58% 42%)"/>
      <stop offset="1" stop-color="hsl(${third} 52% 22%)"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.7" cy="0.25" r="0.75">
      <stop offset="0" stop-color="hsl(${second} 90% 74%)" stop-opacity="0.75"/>
      <stop offset="1" stop-color="hsl(${second} 90% 74%)" stop-opacity="0"/>
    </radialGradient>
    <filter id="blur"><feGaussianBlur stdDeviation="26"/></filter>
  </defs>
  <rect width="600" height="600" fill="url(#bg)"/>
  <circle cx="${offset + 190}" cy="140" r="190" fill="url(#glow)" filter="url(#blur)"/>
  <circle cx="120" cy="500" r="210" fill="none" stroke="white" stroke-opacity="0.13" stroke-width="2"/>
  <circle cx="120" cy="500" r="150" fill="none" stroke="white" stroke-opacity="0.1" stroke-width="2"/>
  <path d="M-40 ${430 - (value % 90)} C 150 280, 330 ${610 - (value % 120)}, 640 300" fill="none" stroke="white" stroke-opacity="0.18" stroke-width="3"/>
  <text x="52" y="126" font-family="Arial, Helvetica, sans-serif" font-size="118" font-weight="700" fill="white" fill-opacity="0.92">${label}</text>
  <text x="54" y="548" font-family="Arial, Helvetica, sans-serif" font-size="24" letter-spacing="3" fill="white" fill-opacity="0.7">${title}</text>
</svg>`;
}

export function generateCoverDataUrl(item: OgItem): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(generateCoverSvg(item))}`;
}

export function hasStoredArtwork(item: OgItem): boolean {
  return Boolean(mediaArtwork(item));
}

/** Declared artwork first; generated art keeps every item visually complete. */
export function artworkForItem(item: OgItem): string | null {
  return mediaArtwork(item) ?? (item.kind === 'audio' || item.kind === 'video' ? generateCoverDataUrl(item) : null);
}
