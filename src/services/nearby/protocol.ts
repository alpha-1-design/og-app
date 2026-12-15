/**
 * Pure helpers for nearby phone-to-phone transfer (see docs/NEARBY-TRANSFER.md).
 *
 * Nothing here touches the network: the native plugin does that. These helpers
 * decide the pairing code, the frame layout on the socket, the progress the UI
 * shows and when discovery has failed. Keeping them pure makes the tricky parts
 * testable without two phones.
 */

/** mDNS service type OG advertises. The trailing dot is required by DNS-SD. */
export const NEARBY_SERVICE_TYPE = '_ogshare._tcp.';

/** Label of the folder received files land in, inside Downloads. */
export const NEARBY_FOLDER_LABEL = 'OG/Nearby';

/** Discovery gives up after this long and offers the code instead. */
export const DISCOVERY_TIMEOUT_MS = 8_000;

/** Largest frame header accepted from the wire (guards against a hostile sender). */
export const MAX_FRAME_HEADER_BYTES = 64 * 1024;

/** One file the sender offers. `uri` stays on the sending phone. */
export interface NearbyFileRef {
  uri: string;
  name: string;
  mime: string;
  size: number;
}

/** What an incoming offer lists; the receiver never sees the sender's paths. */
export interface NearbyOfferFile {
  name: string;
  size: number;
}

export interface NearbyOffer {
  senderName: string;
  files: NearbyOfferFile[];
  totalBytes: number;
}

/** Six digits, easy to read out loud across two phones. */
export function createPairingCode(random: () => number = Math.random): string {
  const value = Math.floor(Math.abs(random()) * 1_000_000);
  return String(value % 1_000_000).padStart(6, '0');
}

/** Keeps only digits and caps the length, so the input can be typed freely. */
export function normalizeCode(value: string, length = 6): string {
  return value.replace(/\D+/g, '').slice(0, length);
}

/** True when the typed code is complete and equals the one on the other screen. */
export function codeMatches(typed: string, actual: string): boolean {
  const a = normalizeCode(typed);
  const b = normalizeCode(actual);
  if (a.length !== 6 || b.length !== 6) return false;
  // Compare every character: a short circuit on the first mismatch leaks timing.
  let mismatch = 0;
  for (let index = 0; index < 6; index += 1) mismatch |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return mismatch === 0;
}

/** Random one-time token that proves the sender saw the receiver's screen. */
export function createSessionToken(random: () => number = Math.random): string {
  let token = '';
  for (let index = 0; index < 4; index += 1) {
    token += Math.floor(Math.abs(random()) * 0xffffffff)
      .toString(16)
      .padStart(8, '0');
  }
  return token;
}

/**
 * A frame is a 4-byte big-endian length followed by that many UTF-8 bytes of
 * JSON. The length prefix lets the reader know when a header is complete before
 * any file bytes follow.
 */
export function frameHeader(payload: unknown): Uint8Array {
  const json = new TextEncoder().encode(JSON.stringify(payload));
  if (json.byteLength === 0) throw new Error('An empty frame cannot be sent.');
  if (json.byteLength > MAX_FRAME_HEADER_BYTES) {
    throw new Error('That offer is too large to send in one frame.');
  }
  const frame = new Uint8Array(4 + json.byteLength);
  const view = new DataView(frame.buffer);
  view.setUint32(0, json.byteLength, false);
  frame.set(json, 4);
  return frame;
}

export type FrameRead =
  | { kind: 'incomplete' }
  | { kind: 'invalid'; reason: string }
  | { kind: 'frame'; value: unknown; byteLength: number };

/**
 * Reads one frame out of the start of `bytes`. `incomplete` means more socket
 * data is needed; `invalid` means the peer is not speaking OG's protocol.
 */
export function readFrameHeader(bytes: Uint8Array): FrameRead {
  if (bytes.byteLength < 4) return { kind: 'incomplete' };
  const length = new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0, false);
  if (length === 0) return { kind: 'invalid', reason: 'empty frame' };
  if (length > MAX_FRAME_HEADER_BYTES) return { kind: 'invalid', reason: 'frame too large' };
  if (bytes.byteLength < 4 + length) return { kind: 'incomplete' };
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(4, 4 + length));
  } catch {
    return { kind: 'invalid', reason: 'frame is not UTF-8' };
  }
  try {
    return { kind: 'frame', value: JSON.parse(text) as unknown, byteLength: 4 + length };
  } catch {
    return { kind: 'invalid', reason: 'frame is not JSON' };
  }
}

/** 0 to 1, and never above 1 when the peer reports a bad total. */
export function progressFraction(sent: number, total: number): number {
  if (!Number.isFinite(total) || total <= 0) return 0;
  if (!Number.isFinite(sent) || sent <= 0) return 0;
  return Math.min(1, sent / total);
}

/** Progress in whole percent, for the label next to the ring. */
export function progressPercent(sent: number, total: number): number {
  return Math.round(progressFraction(sent, total) * 100);
}

/** "12.4 MB/s" from a byte count and the time it took. */
export function formatSpeed(bytes: number, elapsedMs: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0 || !Number.isFinite(elapsedMs) || elapsedMs <= 0) {
    return '0 B/s';
  }
  const perSecond = bytes / (elapsedMs / 1000);
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = perSecond;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value < 10 && unit > 0 ? value.toFixed(1) : Math.round(value)} ${units[unit]}/s`;
}

export type DiscoveryPhase = 'searching' | 'found' | 'isolated';

/**
 * `isolated` is the honest name for "we looked and saw nothing", which is what
 * a router with client isolation produces. The UI offers the QR/code fallback
 * instead of spinning for ever.
 */
export function discoveryPhase(
  deviceCount: number,
  elapsedMs: number,
  timeoutMs = DISCOVERY_TIMEOUT_MS,
): DiscoveryPhase {
  if (deviceCount > 0) return 'found';
  return elapsedMs >= timeoutMs ? 'isolated' : 'searching';
}

/** Adds " (2)", " (3)"… until the name is free. Never overwrites a file. */
export function uniqueFileName(name: string, taken: ReadonlySet<string>): string {
  const clean = name.trim() || 'Received file';
  if (!taken.has(clean.toLowerCase())) return clean;
  const dot = clean.lastIndexOf('.');
  const stem = dot > 0 ? clean.slice(0, dot) : clean;
  const extension = dot > 0 ? clean.slice(dot) : '';
  let counter = 2;
  let candidate = `${stem} (${counter})${extension}`;
  while (taken.has(candidate.toLowerCase())) {
    counter += 1;
    candidate = `${stem} (${counter})${extension}`;
  }
  return candidate;
}

/** One line the receiver shows: "3 files · 412 MB". */
export function describeOffer(offer: NearbyOffer): string {
  const count = offer.files.length;
  const files = count === 1 ? '1 file' : `${count} files`;
  return `${files} · ${formatBytes(offer.totalBytes)}`;
}

/** Compact size for the offer line and the progress labels. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value < 10 && unit > 0 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
}

/** Vault items never travel: their contents are not readable outside the vault. */
export function nearbyBlockReason(vaulted: boolean): string | null {
  return vaulted
    ? 'This item is in your private vault. Move it out of the vault before sending it to another phone.'
    : null;
}
