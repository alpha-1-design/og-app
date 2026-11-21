import { Filesystem } from '@capacitor/filesystem';
import { registerPlugin } from '@capacitor/core';
import type { FileSystemApi } from '../index';

/**
 * Native byte reader. The Filesystem plugin is fine for app storage but its
 * content:// support depends on the provider; this opens the stream directly, so
 * every scanned file (MediaStore, SAF, FileProvider) can be read.
 */
interface NativeBytesReader {
  readFileBytes(options: { uri: string }): Promise<{ data: string }>;
}

const nativeBytesReader = registerPlugin<NativeBytesReader>('DeviceScanner');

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
    if (uri.startsWith('content://') || uri.startsWith('file://')) {
      const result = await nativeBytesReader.readFileBytes({ uri });
      if (typeof result.data !== 'string') throw new Error(`No bytes returned for ${uri}`);
      return decodeBase64(result.data);
    }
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
