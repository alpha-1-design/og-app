import type { OgItem } from '../types/OgItem';
import { mediaArtwork } from '../modules/media/metadata';

export const COVER_STYLES = ['galaxy', 'blackhole', 'moon', 'nebula', 'aurora', 'grid', 'riso', 'signal'] as const;
export type CoverArtStyle = (typeof COVER_STYLES)[number];

export const COVER_STYLE_LABELS: Record<CoverArtStyle, string> = {
  galaxy: 'Galaxy',
  blackhole: 'Black hole',
  moon: 'Moon',
  nebula: 'Nebula',
  aurora: 'Aurora',
  grid: 'Grid',
  riso: 'Riso',
  signal: 'Signal',
};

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

function kindLabel(kind: OgItem['kind']): string {
  return kind.toUpperCase();
}

function seedOf(item: OgItem): { value: number; hue: number; second: number; third: number } {
  const value = hash(`${item.id}|${item.title}|${item.metadata.artist ?? ''}`);
  const hue = value % 360;
  const second = (hue + 42 + (value % 38)) % 360;
  const third = (hue + 200) % 360;
  return { value, hue, second, third };
}

function starField(value: number, count = 30): string {
  return Array.from({ length: count }, (_, index) => {
    const x = (value + index * 97) % 600;
    const y = (value * 3 + index * 53) % 600;
    const radius = 0.8 + ((value + index * 17) % 16) / 10;
    const opacity = 0.25 + ((value + index * 11) % 60) / 100;
    return `<circle cx="${x}" cy="${y}" r="${radius.toFixed(1)}" fill="white" fill-opacity="${opacity.toFixed(2)}"/>`;
  }).join('');
}

function nebulaSvg(hue: number, value: number, label: string, title: string, kind: string): string {
  const deep = hue;
  const violet = (hue + 38 + (value % 44)) % 360;
  const cyan = (hue + 190 + (value % 90)) % 360;
  const stars = starField(value);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="hsl(${deep} 78% 8%)"/>
      <stop offset="0.55" stop-color="hsl(${violet} 74% 20%)"/>
      <stop offset="1" stop-color="hsl(${cyan} 82% 12%)"/>
    </linearGradient>
    <radialGradient id="cloudA" cx="0.35" cy="0.35" r="0.7">
      <stop offset="0" stop-color="hsl(${violet} 96% 70%)" stop-opacity="0.85"/>
      <stop offset="1" stop-color="hsl(${violet} 96% 70%)" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="cloudB" cx="0.7" cy="0.65" r="0.72">
      <stop offset="0" stop-color="hsl(${cyan} 94% 64%)" stop-opacity="0.7"/>
      <stop offset="1" stop-color="hsl(${cyan} 94% 64%)" stop-opacity="0"/>
    </radialGradient>
    <filter id="soft"><feGaussianBlur stdDeviation="34"/></filter>
  </defs>
  <rect width="600" height="600" fill="url(#bg)"/>
  <g filter="url(#soft)">
    <ellipse cx="${170 + (value % 110)}" cy="${180 + (value % 90)}" rx="240" ry="180" fill="url(#cloudA)"/>
    <ellipse cx="${420 - (value % 90)}" cy="${430 - (value % 70)}" rx="260" ry="190" fill="url(#cloudB)"/>
  </g>
  <g>${stars}</g>
  <circle cx="300" cy="280" r="168" fill="none" stroke="white" stroke-opacity="0.12" stroke-width="2"/>
  <circle cx="300" cy="280" r="112" fill="none" stroke="hsl(${cyan} 94% 72%)" stroke-opacity="0.38" stroke-width="2"/>
  <text x="300" y="318" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="122" font-weight="700" fill="white" fill-opacity="0.92">${label}</text>
  <text x="42" y="58" font-family="Arial, Helvetica, sans-serif" font-size="17" letter-spacing="5" fill="white" fill-opacity="0.7">${escapeXml(kind)}</text>
  <text x="42" y="548" font-family="Arial, Helvetica, sans-serif" font-size="24" letter-spacing="2" fill="white" fill-opacity="0.84">${escapeXml(title)}</text>
</svg>`;
}

function galaxySvg(hue: number, value: number, label: string, title: string, kind: string): string {
  const blue = hue;
  const violet = (hue + 44 + (value % 46)) % 360;
  const tilt = value % 50 - 25;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="hsl(${blue} 76% 7%)"/>
      <stop offset="1" stop-color="hsl(${violet} 70% 16%)"/>
    </linearGradient>
    <radialGradient id="core" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="white" stop-opacity="0.95"/>
      <stop offset="0.35" stop-color="hsl(${blue} 96% 74%)" stop-opacity="0.7"/>
      <stop offset="1" stop-color="hsl(${violet} 96% 68%)" stop-opacity="0"/>
    </radialGradient>
    <filter id="soft"><feGaussianBlur stdDeviation="12"/></filter>
  </defs>
  <rect width="600" height="600" fill="url(#bg)"/>
  <g>${starField(value, 38)}</g>
  <g transform="translate(300 280) rotate(${tilt})" filter="url(#soft)" fill="none" stroke-linecap="round">
    <path d="M0 0 C 70 -40 180 -80 260 -20" stroke="hsl(${blue} 96% 72%)" stroke-opacity="0.6" stroke-width="26"/>
    <path d="M0 0 C -70 40 -180 80 -260 20" stroke="hsl(${violet} 96% 72%)" stroke-opacity="0.55" stroke-width="26"/>
    <path d="M0 0 C 40 80 110 160 40 240" stroke="hsl(${blue} 96% 68%)" stroke-opacity="0.34" stroke-width="16"/>
    <path d="M0 0 C -40 -80 -110 -160 -40 -240" stroke="hsl(${violet} 96% 68%)" stroke-opacity="0.34" stroke-width="16"/>
  </g>
  <circle cx="300" cy="280" r="96" fill="url(#core)"/>
  <text x="300" y="296" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="84" font-weight="700" fill="white" fill-opacity="0.94">${label}</text>
  <text x="42" y="58" font-family="Arial, Helvetica, sans-serif" font-size="17" letter-spacing="5" fill="white" fill-opacity="0.72">${escapeXml(kind)}</text>
  <text x="42" y="548" font-family="Arial, Helvetica, sans-serif" font-size="24" letter-spacing="2" fill="white" fill-opacity="0.86">${escapeXml(title)}</text>
</svg>`;
}

function blackHoleSvg(hue: number, value: number, label: string, title: string, kind: string): string {
  const heat = hue;
  const cold = (hue + 150 + (value % 60)) % 360;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600">
  <defs>
    <radialGradient id="bg" cx="0.5" cy="0.5" r="0.75">
      <stop offset="0" stop-color="#05060a"/>
      <stop offset="1" stop-color="hsl(${cold} 60% 9%)"/>
    </radialGradient>
    <linearGradient id="disk" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="hsl(${cold} 94% 66%)" stop-opacity="0.15"/>
      <stop offset="0.5" stop-color="hsl(${heat} 96% 62%)" stop-opacity="0.95"/>
      <stop offset="1" stop-color="hsl(${cold} 94% 66%)" stop-opacity="0.15"/>
    </linearGradient>
    <filter id="soft"><feGaussianBlur stdDeviation="8"/></filter>
  </defs>
  <rect width="600" height="600" fill="url(#bg)"/>
  <g>${starField(value, 42)}</g>
  <g transform="translate(300 280) rotate(-14)" filter="url(#soft)" fill="none">
    <ellipse rx="240" ry="74" stroke="url(#disk)" stroke-width="30"/>
    <ellipse rx="190" ry="54" stroke="hsl(${heat} 96% 70%)" stroke-opacity="0.5" stroke-width="12"/>
    <ellipse rx="270" ry="92" stroke="hsl(${cold} 96% 72%)" stroke-opacity="0.24" stroke-width="5"/>
  </g>
  <circle cx="300" cy="280" r="118" fill="#030406"/>
  <circle cx="300" cy="280" r="120" fill="none" stroke="hsl(${heat} 96% 72%)" stroke-opacity="0.7" stroke-width="3"/>
  <text x="300" y="298" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="72" font-weight="700" fill="white" fill-opacity="0.9">${label}</text>
  <text x="42" y="58" font-family="Arial, Helvetica, sans-serif" font-size="17" letter-spacing="5" fill="white" fill-opacity="0.68">${escapeXml(kind)}</text>
  <text x="42" y="548" font-family="Arial, Helvetica, sans-serif" font-size="24" letter-spacing="2" fill="white" fill-opacity="0.84">${escapeXml(title)}</text>
</svg>`;
}

function moonSvg(hue: number, value: number, label: string, title: string, kind: string): string {
  const sky = hue;
  const craters = Array.from({ length: 6 }, (_, index) => {
    const cx = 300 + ((value + index * 61) % 150) - 75;
    const cy = 250 + ((value * 2 + index * 43) % 150) - 75;
    const r = 10 + ((value + index * 19) % 22);
    return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#9aa3a8" fill-opacity="0.32"/>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="hsl(${sky} 70% 8%)"/>
      <stop offset="1" stop-color="hsl(${sky + 28} 64% 20%)"/>
    </linearGradient>
    <radialGradient id="moon" cx="0.35" cy="0.3" r="0.8">
      <stop offset="0" stop-color="#f6f1e4"/>
      <stop offset="1" stop-color="#aeb8bd"/>
    </radialGradient>
    <radialGradient id="haze" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="white" stop-opacity="0.22"/>
      <stop offset="1" stop-color="white" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="600" height="600" fill="url(#bg)"/>
  <g>${starField(value, 34)}</g>
  <circle cx="300" cy="260" r="210" fill="url(#haze)"/>
  <circle cx="300" cy="260" r="166" fill="url(#moon)"/>
  ${craters}
  <text x="300" y="292" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="104" font-weight="700" fill="#202a31" fill-opacity="0.82">${label}</text>
  <text x="42" y="58" font-family="Arial, Helvetica, sans-serif" font-size="17" letter-spacing="5" fill="white" fill-opacity="0.7">${escapeXml(kind)}</text>
  <text x="42" y="548" font-family="Arial, Helvetica, sans-serif" font-size="24" letter-spacing="2" fill="white" fill-opacity="0.86">${escapeXml(title)}</text>
</svg>`;
}

function auroraSvg(hue: number, second: number, third: number, value: number, label: string, title: string, kind: string): string {
  const offset = 150 + (value % 130);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1" gradientTransform="rotate(${value % 180} .5 .5)">
      <stop offset="0" stop-color="hsl(${hue} 64% 25%)"/>
      <stop offset="0.55" stop-color="hsl(${second} 58% 40%)"/>
      <stop offset="1" stop-color="hsl(${third} 52% 18%)"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.7" cy="0.25" r="0.75">
      <stop offset="0" stop-color="hsl(${second} 95% 76%)" stop-opacity="0.8"/>
      <stop offset="1" stop-color="hsl(${second} 95% 76%)" stop-opacity="0"/>
    </radialGradient>
    <filter id="blur"><feGaussianBlur stdDeviation="24"/></filter>
  </defs>
  <rect width="600" height="600" fill="url(#bg)"/>
  <circle cx="${offset + 180}" cy="150" r="190" fill="url(#glow)" filter="url(#blur)"/>
  <circle cx="120" cy="510" r="220" fill="none" stroke="white" stroke-opacity="0.16" stroke-width="2"/>
  <circle cx="120" cy="510" r="150" fill="none" stroke="white" stroke-opacity="0.1" stroke-width="2"/>
  <path d="M-40 ${430 - (value % 90)} C 150 270, 330 ${610 - (value % 120)}, 640 300" fill="none" stroke="white" stroke-opacity="0.2" stroke-width="3"/>
  <text x="52" y="132" font-family="Arial, Helvetica, sans-serif" font-size="112" font-weight="700" fill="white" fill-opacity="0.94">${label}</text>
  <text x="54" y="166" font-family="Arial, Helvetica, sans-serif" font-size="18" letter-spacing="4" fill="white" fill-opacity="0.65">${escapeXml(kind)}</text>
  <text x="54" y="548" font-family="Arial, Helvetica, sans-serif" font-size="24" letter-spacing="2" fill="white" fill-opacity="0.76">${escapeXml(title)}</text>
</svg>`;
}

function gridSvg(hue: number, second: number, value: number, label: string, title: string, kind: string): string {
  const neon = `hsl(${second} 92% 68%)`;
  const horizon = 330 + (value % 70);
  const lines = Array.from({ length: 9 }, (_, index) => `<path d="M0 ${(horizon + index * index * 4.6).toFixed(0)} H600"/>`).join('');
  const rays = Array.from({ length: 12 }, (_, index) => `<path d="M300 ${horizon} L${index * 60} 600"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="hsl(${hue} 62% 12%)"/>
      <stop offset="1" stop-color="hsl(${second} 70% 22%)"/>
    </linearGradient>
  </defs>
  <rect width="600" height="600" fill="url(#sky)"/>
  <circle cx="300" cy="205" r="126" fill="none" stroke="${neon}" stroke-opacity="0.9" stroke-width="3"/>
  <circle cx="300" cy="205" r="84" fill="${neon}" fill-opacity="0.12"/>
  <g stroke="${neon}" stroke-opacity="0.26" stroke-width="1">${lines}${rays}</g>
  <text x="300" y="238" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="104" font-weight="700" fill="${neon}" fill-opacity="0.9">${label}</text>
  <text x="40" y="58" font-family="Arial, Helvetica, sans-serif" font-size="17" letter-spacing="5" fill="${neon}" fill-opacity="0.8">${escapeXml(kind)}</text>
  <text x="40" y="548" font-family="Arial, Helvetica, sans-serif" font-size="24" letter-spacing="2" fill="white" fill-opacity="0.82">${escapeXml(title)}</text>
</svg>`;
}

function risoSvg(hue: number, second: number, value: number, label: string, title: string, kind: string): string {
  const ink = `hsl(${hue} 68% 42%)`;
  const accent = `hsl(${second} 78% 54%)`;
  const paper = '#f2e9d5';
  const cx = 170 + (value % 110);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600">
  <defs>
    <pattern id="dots" width="18" height="18" patternUnits="userSpaceOnUse">
      <circle cx="4" cy="4" r="3" fill="${accent}" fill-opacity="0.32"/>
    </pattern>
  </defs>
  <rect width="600" height="600" fill="${paper}"/>
  <circle cx="${cx}" cy="245" r="210" fill="${ink}"/>
  <circle cx="${cx}" cy="245" r="210" fill="url(#dots)"/>
  <path d="M-20 430 C 160 320, 360 ${500 - (value % 60)}, 640 360 L640 620 L-20 620 Z" fill="${accent}" fill-opacity="0.88"/>
  <text x="${cx - 150}" y="290" font-family="Arial, Helvetica, sans-serif" font-size="120" font-weight="700" fill="${paper}" fill-opacity="0.95">${label}</text>
  <text x="42" y="58" font-family="Arial, Helvetica, sans-serif" font-size="17" letter-spacing="5" fill="${ink}" fill-opacity="0.8">${escapeXml(kind)}</text>
  <text x="42" y="548" font-family="Arial, Helvetica, sans-serif" font-size="25" font-weight="600" letter-spacing="1" fill="${paper}">${escapeXml(title)}</text>
</svg>`;
}

function signalSvg(hue: number, second: number, value: number, label: string, title: string, kind: string): string {
  const bars = Array.from({ length: 24 }, (_, index) => {
    const height = 40 + ((value + index * 37) % 230);
    const x = 34 + index * 23;
    return `<rect x="${x}" y="${(300 - height / 2).toFixed(0)}" width="10" height="${height}" rx="5" fill="hsl(${second} 88% 62%)" fill-opacity="${(0.45 + (index % 5) * 0.12).toFixed(2)}"/>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="hsl(${hue} 58% 13%)"/>
      <stop offset="1" stop-color="hsl(${second} 60% 24%)"/>
    </linearGradient>
  </defs>
  <rect width="600" height="600" fill="url(#bg)"/>
  <text x="300" y="390" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="240" font-weight="700" fill="white" fill-opacity="0.07">${label}</text>
  <g>${bars}</g>
  <path d="M40 300 H560" stroke="white" stroke-opacity="0.16" stroke-width="2"/>
  <text x="40" y="58" font-family="Arial, Helvetica, sans-serif" font-size="17" letter-spacing="5" fill="white" fill-opacity="0.7">${escapeXml(kind)}</text>
  <text x="40" y="548" font-family="Arial, Helvetica, sans-serif" font-size="24" letter-spacing="2" fill="white" fill-opacity="0.84">${escapeXml(title)}</text>
</svg>`;
}

export interface CoverArtOptions {
  /** Removes baked-in corner kind/title labels so artwork stays clean under UI overlays and cropped posters. */
  clean?: boolean;
}

function stripCornerLabels(svg: string): string {
  return svg.replace(/\s*<text\s+x="(?:40|42|54)"\s+y="(?:58|166|548)"[^>]*>[\s\S]*?<\/text>/g, '');
}

/** Deterministic, local cover art for items that arrive without any artwork. */
export function generateCoverSvg(item: OgItem, style: CoverArtStyle = 'galaxy', options?: CoverArtOptions): string {
  const { value, hue, second, third } = seedOf(item);
  const label = escapeXml(initials(item.title || 'OG'));
  const title = (item.title || 'Untitled').slice(0, 26);
  const kind = kindLabel(item.kind);

  let svg: string;
  switch (style) {
    case 'aurora':
      svg = auroraSvg(hue, second, third, value, label, title, kind);
      break;
    case 'blackhole':
      svg = blackHoleSvg(hue, value, label, title, kind);
      break;
    case 'grid':
      svg = gridSvg(hue, second, value, label, title, kind);
      break;
    case 'moon':
      svg = moonSvg(hue, value, label, title, kind);
      break;
    case 'nebula':
      svg = nebulaSvg(hue, value, label, title, kind);
      break;
    case 'riso':
      svg = risoSvg(hue, second, value, label, title, kind);
      break;
    case 'signal':
      svg = signalSvg(hue, second, value, label, title, kind);
      break;
    case 'galaxy':
    default:
      svg = galaxySvg(hue, value, label, title, kind);
      break;
  }

  return options?.clean ? stripCornerLabels(svg) : svg;
}

export function generateCoverDataUrl(item: OgItem, style: CoverArtStyle = 'galaxy', options?: CoverArtOptions): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(generateCoverSvg(item, style, options))}`;
}

export function hasStoredArtwork(item: OgItem): boolean {
  return Boolean(mediaArtwork(item));
}

/** Declared artwork first; generated art keeps every item visually complete. */
export function artworkForItem(item: OgItem, style: CoverArtStyle = 'galaxy', options?: CoverArtOptions): string | null {
  return mediaArtwork(item) ?? generateCoverDataUrl(item, style, options);
}
