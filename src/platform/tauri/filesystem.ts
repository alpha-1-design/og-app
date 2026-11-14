import type { FileSystemApi } from '../index';

export class TauriFileSystem implements FileSystemApi {
  async readFile(): Promise<Uint8Array> {
    throw new Error('TauriFileSystem.readFile not implemented');
  }

  async readUriBytes(): Promise<Uint8Array> {
    throw new Error('TauriFileSystem.readUriBytes not implemented');
  }

  async writeFile(): Promise<void> {
    throw new Error('TauriFileSystem.writeFile not implemented');
  }

  async deleteFile(): Promise<void> {
    throw new Error('TauriFileSystem.deleteFile not implemented');
  }

  async stat(): Promise<{ size: number; modifiedAt: number }> {
    throw new Error('TauriFileSystem.stat not implemented');
  }
}
