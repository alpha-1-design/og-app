export interface ArtworkPalette {
  primary: string;
  secondary: string;
  glow: string;
  soft: string;
  ink: string;
  /** Layered ambient colours. Kept as rgba so surfaces can overlap without going muddy. */
  aura: string;
  haze: string;
  veil: string;
  depth: string;
}

const cache = new Map<string, ArtworkPalette>();

function hash(value: string): number {
  let result = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    result ^= value.charCodeAt(index);
    result = Math.imul(result, 16777619);
  }
  return Math.abs(result >>> 0);
}

function toHex(value: number): string {
  return Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0');
}

function asHex(red: number, green: number, blue: number): string {
  return `#${toHex(red)}${toHex(green)}${toHex(blue)}`;
}

function rgba(hex: string, alpha: number): string {
  const red = Number.parseInt(hex.slice(1, 3), 16);
  const green = Number.parseInt(hex.slice(3, 5), 16);
  const blue = Number.parseInt(hex.slice(5, 7), 16);
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

function darken(hex: string, amount: number): string {
  const red = Number.parseInt(hex.slice(1, 3), 16);
  const green = Number.parseInt(hex.slice(3, 5), 16);
  const blue = Number.parseInt(hex.slice(5, 7), 16);
  return asHex(red * (1 - amount), green * (1 - amount), blue * (1 - amount));
}

function readableInk(hex: string): string {
  const red = Number.parseInt(hex.slice(1, 3), 16);
  const green = Number.parseInt(hex.slice(3, 5), 16);
  const blue = Number.parseInt(hex.slice(5, 7), 16);
  return (red * 299 + green * 587 + blue * 114) / 1000 > 150 ? '#171817' : '#ffffff';
}

function buildPalette(primary: string, secondary: string): ArtworkPalette {
  return {
    primary,
    secondary,
    glow: rgba(primary, 0.5),
    soft: rgba(secondary, 0.28),
    ink: readableInk(primary),
    aura: rgba(primary, 0.52),
    haze: rgba(secondary, 0.4),
    veil: rgba(primary, 0.16),
    depth: rgba(darken(secondary, 0.45), 0.34),
  };
}

export function fallbackPalette(seed: string): ArtworkPalette {
  const value = hash(seed);
  const hue = value % 360;
  const second = (hue + 38) % 360;
  const hslToHex = (h: number, s: number, l: number) => {
    const chroma = (1 - Math.abs(2 * l - 1)) * s;
    const x = chroma * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - chroma / 2;
    const [r, g, b] = h < 60 ? [chroma, x, 0] : h < 120 ? [x, chroma, 0] : h < 180 ? [0, chroma, x]
      : h < 240 ? [0, x, chroma] : h < 300 ? [x, 0, chroma] : [chroma, 0, x];
    return asHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
  };
  return buildPalette(hslToHex(hue, 0.68, 0.42), hslToHex(second, 0.72, 0.58));
}

/**
 * Samples the artwork on a small canvas and returns two usable colours.
 * Falls back to a stable metadata-derived palette for tainted or missing art.
 */
export async function paletteForArtwork(url: string | null | undefined, seed: string): Promise<ArtworkPalette> {
  const key = `${seed}|${url ?? ''}`;
  const cached = cache.get(key);
  if (cached) return cached;
  if (!url) {
    const fallback = fallbackPalette(seed);
    cache.set(key, fallback);
    return fallback;
  }

  try {
    const image = new Image();
    if (/^https?:/i.test(url)) image.crossOrigin = 'anonymous';
    image.decoding = 'async';
    image.src = url;
    await image.decode();

    const canvas = document.createElement('canvas');
    canvas.width = 24;
    canvas.height = 24;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('No canvas context');
    context.drawImage(image, 0, 0, 24, 24);
    const { data } = context.getImageData(0, 0, 24, 24);

    const buckets = new Map<string, { count: number; r: number; g: number; b: number }>();
    for (let index = 0; index < data.length; index += 4) {
      if (data[index + 3] < 160) continue;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const max = Math.max(red, green, blue);
      const min = Math.min(red, green, blue);
      if (max < 26 || max - min < 18) continue;
      const keyColor = `${red >> 5}-${green >> 5}-${blue >> 5}`;
      const bucket = buckets.get(keyColor) ?? { count: 0, r: 0, g: 0, b: 0 };
      bucket.count += 1;
      bucket.r += red;
      bucket.g += green;
      bucket.b += blue;
      buckets.set(keyColor, bucket);
    }

    const ranked = [...buckets.values()]
      .sort((a, b) => b.count - a.count)
      .map((bucket) => asHex(bucket.r / bucket.count, bucket.g / bucket.count, bucket.b / bucket.count));
    if (ranked.length === 0) throw new Error('No colourful pixels');
    const primary = ranked[0];
    const secondary = ranked.find((color) => color !== primary) ?? ranked[0];
    const palette = buildPalette(primary, secondary);
    cache.set(key, palette);
    return palette;
  } catch {
    const fallback = fallbackPalette(seed);
    cache.set(key, fallback);
    return fallback;
  }
}
