import { deviceScanner } from '../platform/capacitor/deviceScanner';
import { getPlatform } from '../platform/runtime';
import { onlineLookupEnabled } from '../store/useLookupStore';

/**
 * Online lookups (cover art, lyrics) are user-initiated and can be switched
 * off in Settings. OG still has no background network calls: nothing here runs
 * until someone asks for a cover or a lyric sheet.
 */
export class LookupDisabledError extends Error {
  constructor() {
    super('Online lookups are switched off in Settings.');
    this.name = 'LookupDisabledError';
  }
}

function requireHttps(url: string): void {
  if (!/^https:\/\//i.test(url)) throw new Error('Online lookups use https only.');
}

function requireOnline(): void {
  if (!onlineLookupEnabled()) throw new LookupDisabledError();
}

/** Text (JSON) from an https address, through Android or the browser. */
export async function fetchRemoteText(url: string, maxBytes = 1_500_000): Promise<string> {
  requireOnline();
  requireHttps(url);
  if (getPlatform().kind === 'capacitor') {
    return deviceScanner.httpGetText(url, maxBytes);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(url, { signal: controller.signal, credentials: 'omit' });
    if (!response.ok) throw new Error(`The lookup service answered ${response.status}.`);
    return await response.text();
  } finally {
    clearTimeout(timer);
  }
}

/** Image bytes as a data URL. Native fetch avoids WebView CORS entirely. */
export async function fetchRemoteImageDataUrl(url: string): Promise<string> {
  requireOnline();
  requireHttps(url);
  if (getPlatform().kind === 'capacitor') {
    return deviceScanner.httpGetImage(url);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const response = await fetch(url, { signal: controller.signal, credentials: 'omit' });
    if (!response.ok) throw new Error(`The image could not be downloaded (${response.status}).`);
    const blob = await response.blob();
    if (!blob.type.startsWith('image/')) throw new Error('That link did not return an image.');
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(new Error('The image could not be read.'));
      reader.readAsDataURL(blob);
    });
  } finally {
    clearTimeout(timer);
  }
}
