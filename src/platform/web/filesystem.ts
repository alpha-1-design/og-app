import type { FileSystemApi } from '../index';

export class WebFileSystem implements FileSystemApi {
  #root: Promise<FileSystemDirectoryHandle | null> | null = null;
  #memory = new Map<string, Uint8Array>();

  #dir(): Promise<FileSystemDirectoryHandle | null> {
    if (!this.#root) {
      this.#root = navigator.storage?.getDirectory
        ? navigator.storage.getDirectory().catch(() => null)
        : Promise.resolve(null);
    }
    return this.#root;
  }

  async readFile(key: string): Promise<Uint8Array> {
    const root = await this.#dir();
    if (!root) {
      const data = this.#memory.get(key);
      if (!data) throw new Error(`File not found: ${key}`);
      return data;
    }
    const handle = await root.getFileHandle(key);
    return new Uint8Array(await (await handle.getFile()).arrayBuffer());
  }

  async writeFile(key: string, data: Uint8Array): Promise<void> {
    const root = await this.#dir();
    if (!root) {
      this.#memory.set(key, data.slice());
      return;
    }
    const handle = await root.getFileHandle(key, { create: true });
    const writable = await handle.createWritable();
    await writable.write(new Uint8Array(data));
    await writable.close();
  }

  async deleteFile(key: string): Promise<void> {
    const root = await this.#dir();
    if (!root) {
      this.#memory.delete(key);
      return;
    }
    try {
      await root.removeEntry(key);
    } catch (error) {
      if ((error as DOMException).name !== 'NotFoundError') throw error;
    }
  }

  async stat(key: string): Promise<{ size: number; modifiedAt: number }> {
    const root = await this.#dir();
    if (!root) {
      const data = this.#memory.get(key);
      if (!data) throw new Error(`File not found: ${key}`);
      return { size: data.length, modifiedAt: 0 };
    }
    const file = await (await root.getFileHandle(key)).getFile();
    return { size: file.size, modifiedAt: file.lastModified };
  }

  async readUriBytes(uri: string): Promise<Uint8Array> {
    const response = await fetch(uri);
    if (!response.ok) throw new Error(`Could not read ${uri}`);
    return new Uint8Array(await response.arrayBuffer());
  }
}
