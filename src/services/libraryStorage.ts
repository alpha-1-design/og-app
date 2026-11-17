import type { DatabaseApi } from '../platform';
import { getPlatform } from '../platform/runtime';
import { useLibraryStore } from '../store/useLibraryStore';
import { getVaultKey, onVaultLockChange } from '../store/useVaultStore';
import type { OgItem } from '../types/OgItem';
import { platformAdapters } from './auth/adapters';
import { bytesToHex, hexToBytes } from './auth/bytes';

export const LIBRARY_ITEM_STORE = 'library-items';

/**
 * At-rest encryption for private-vault items.
 *
 * The whole `metadata` object (note body/markdown/content, description, any
 * inline blob/base64 data and custom fields) is sealed as one AES-GCM payload
 * and stored under `metadata.encrypted`. `flags.vault` stays the routing signal
 * and every non-metadata field (title, kind, size, tags, flags…) is left as
 * plaintext so navigation and item shells keep working.
 *
 * CryptoApi.encrypt() generates a fresh 12-byte IV and prepends it to the
 * ciphertext, so `encrypted.data` is hex(IV || ciphertext) — we reuse that
 * implementation rather than rolling our own IV handling.
 *
 * Locked state: vault items stay in the list as metadata-redacted shells (the
 * ciphertext envelope is preserved so a write-back cannot destroy it). The
 * plaintext only exists in memory after the vault key is available.
 */
const ENCRYPTED_MARKER = '__vaultEncrypted';
const ENVELOPE_KEY = 'encrypted';
const ENVELOPE_VERSION = 1;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

interface VaultEnvelope {
  version: number;
  data: string;
}

function isSealed(metadata: Record<string, unknown>): boolean {
  return metadata[ENCRYPTED_MARKER] === true && isEnvelope(metadata[ENVELOPE_KEY]);
}

function isEnvelope(value: unknown): value is VaultEnvelope {
  if (!value || typeof value !== 'object') return false;
  const envelope = value as Partial<VaultEnvelope>;
  return envelope.version === ENVELOPE_VERSION && typeof envelope.data === 'string';
}

/** A vault item shell: no plaintext sensitive fields, ciphertext kept intact. */
function redactedMetadata(metadata: Record<string, unknown>): Record<string, unknown> {
  const shell: Record<string, unknown> = { [ENCRYPTED_MARKER]: true };
  if (isEnvelope(metadata[ENVELOPE_KEY])) shell[ENVELOPE_KEY] = metadata[ENVELOPE_KEY];
  return shell;
}

async function sealMetadata(metadata: Record<string, unknown>, key: CryptoKey): Promise<Record<string, unknown>> {
  const plaintext = encoder.encode(JSON.stringify(metadata));
  const sealed = await platformAdapters.crypto.encrypt(key, plaintext);
  const envelope: VaultEnvelope = { version: ENVELOPE_VERSION, data: bytesToHex(sealed) };
  return { [ENCRYPTED_MARKER]: true, [ENVELOPE_KEY]: envelope };
}

/** Decrypts a sealed metadata object; null when there is no seal to open. */
async function decryptMetadata(
  metadata: Record<string, unknown>,
  key: CryptoKey | null,
): Promise<Record<string, unknown> | null> {
  if (!isSealed(metadata)) return null;
  if (!key) return redactedMetadata(metadata);
  try {
    const envelope = metadata[ENVELOPE_KEY] as VaultEnvelope;
    const plain = await platformAdapters.crypto.decrypt(key, hexToBytes(envelope.data));
    const parsed: unknown = JSON.parse(decoder.decode(plain));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    /* wrong key or corrupt ciphertext — never fail open */
  }
  return redactedMetadata(metadata);
}

/** Reads a stored item. Returns a redacted shell when locked or on any failure. */
async function openItem(item: OgItem, key: CryptoKey | null): Promise<OgItem> {
  if (!item.flags.vault) return item;
  const metadata = item.metadata;
  if (!isSealed(metadata)) {
    // Legacy vault item that is still at rest in plaintext. Do not expose its
    // content while locked; loadLibraryItems migrates it once a key exists.
    return key ? item : { ...item, metadata: {} };
  }
  return { ...item, metadata: (await decryptMetadata(metadata, key))! };
}

/** Encrypts a vault item for persistence. Fails closed when no key is present. */
async function sealForWrite(item: OgItem, key: CryptoKey | null): Promise<OgItem> {
  if (!item.flags.vault) {
    // Moving a sealed item out of the vault requires the key to unseal it.
    if (isSealed(item.metadata)) {
      if (!key) throw new Error('Unlock the vault before moving a private item out.');
      return { ...item, metadata: (await decryptMetadata(item.metadata, key))! };
    }
    return item;
  }
  if (isSealed(item.metadata)) return item; // already a sealed/shell record — keep ciphertext
  // Fail closed: a vault item without a seal must never be persisted while the
  // key is unavailable (that would write plaintext, or overwrite legacy data
  // with an empty redacted shell).
  if (!key) throw new Error('Unlock the vault before saving a private item.');
  return { ...item, metadata: await sealMetadata(item.metadata, key) };
}

/** Re-reads storage after a vault lock/unlock so the store mirrors the key state. */
async function refreshItems(): Promise<void> {
  try {
    const items = await loadLibraryItems();
    useLibraryStore.setState({ items });
  } catch {
    /* keep the last good snapshot if storage is temporarily unavailable */
  }
}

onVaultLockChange(() => {
  void refreshItems();
});

export async function loadLibraryItems(database: DatabaseApi = getPlatform().database): Promise<OgItem[]> {
  const stored = await database.all<OgItem>(LIBRARY_ITEM_STORE);
  const key = getVaultKey();
  const result = await Promise.all(
    stored.map(async (item) => {
      if (item.flags.vault && key && !isSealed(item.metadata)) {
        // One-time migration: seal legacy plaintext-at-rest vault items.
        const sealed: OgItem = { ...item, metadata: await sealMetadata(item.metadata, key) };
        await database.put(LIBRARY_ITEM_STORE, sealed);
        return item; // in-memory callers still see the plaintext
      }
      return openItem(item, key);
    }),
  );
  return result;
}

export async function upsertLibraryItem(
  item: OgItem,
  database: DatabaseApi = getPlatform().database,
): Promise<void> {
  await database.put(LIBRARY_ITEM_STORE, await sealForWrite(item, getVaultKey()));
}

export async function upsertLibraryItems(
  items: OgItem[],
  database: DatabaseApi = getPlatform().database,
): Promise<void> {
  if (items.length === 0) return;
  const prepared = await Promise.all(items.map((item) => sealForWrite(item, getVaultKey())));
  if (database.putMany) {
    await database.putMany(LIBRARY_ITEM_STORE, prepared);
    return;
  }
  for (const item of prepared) await database.put(LIBRARY_ITEM_STORE, item);
}

export function removeLibraryItem(id: string, database: DatabaseApi = getPlatform().database): Promise<void> {
  return database.remove(LIBRARY_ITEM_STORE, id);
}
