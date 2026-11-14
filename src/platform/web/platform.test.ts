import { describe, expect, it } from 'vitest';
import { detectPlatform, getPlatform } from '../runtime';
import { WebCryptoApi } from './crypto';
import { WebFileSystem } from './filesystem';

describe('WebCryptoApi', () => {
  const api = new WebCryptoApi();

  it('derives, encrypts and decrypts', async () => {
    const key = await api.deriveKey('correct horse', api.randomBytes(16));
    const sealed = await api.encrypt(key, new TextEncoder().encode('oG'));
    expect(Array.from(await api.decrypt(key, sealed))).toEqual([111, 71]);
  });

  it('draws distinct random bytes', () => {
    expect(api.randomBytes(8)).not.toEqual(api.randomBytes(8));
  });
});

describe('WebFileSystem', () => {
  it('roundtrips through the OPFS/memory fallback', async () => {
    const fs = new WebFileSystem();
    await fs.writeFile('blob', new Uint8Array([1, 2, 3]));
    expect(await fs.readFile('blob')).toEqual(new Uint8Array([1, 2, 3]));
    expect(await fs.stat('blob')).toEqual({ size: 3, modifiedAt: 0 });
    await fs.deleteFile('blob');
    await expect(fs.readFile('blob')).rejects.toThrow();
  });
});

describe('runtime', () => {
  it('resolves the web adapter', () => {
    expect(detectPlatform()).toBe('web');
    expect(getPlatform().kind).toBe('web');
  });
});
