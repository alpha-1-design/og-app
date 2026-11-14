import { Filesystem } from '@capacitor/filesystem';
import type { FileSystemApi } from '../index';

function decodeBase64(value: string): Uint8Array {
  const binary = atob(value.replace(/\s/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export class CapacitorFileSystem implements FileSystemApi {
  async readFile(): Promise<Uint8Array> {
    throw new Error('CapacitorFileSystem.readFile not implemented');
  }

  async readUriBytes(uri: string): Promise<Uint8Array> {
    const result = await Filesystem.readFile({ path: uri });
    if (typeof result.data !== 'string') throw new Error(`No bytes returned for ${uri}`);
    return decodeBase64(result.data.includes(',') ? (result.data.split(',').pop() ?? '') : result.data);
  }

  async writeFile(): Promise<void> {
    throw new Error('CapacitorFileSystem.writeFile not implemented');
  }

  async deleteFile(): Promise<void> {
    throw new Error('CapacitorFileSystem.deleteFile not implemented');
  }

  async stat(): Promise<{ size: number; modifiedAt: number }> {
    throw new Error('CapacitorFileSystem.stat not implemented');
  }
}
