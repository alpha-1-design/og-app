import type { OgItem } from '../types/OgItem';
import {
  ALLOWED_FOLDER_VOLUME,
  INTERNAL_VOLUME,
  type StorageVolumeInfo,
  type VolumeKind,
  type VolumeState,
} from '../types/StorageVolume';

const VOLUME_KINDS: VolumeKind[] = ['internal', 'sd', 'allowed-folder', 'unknown'];
const VOLUME_STATES: VolumeState[] = ['mounted', 'unmounted', 'unreadable', 'permission-needed'];

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function bytes(value: unknown): number | undefined {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : undefined;
}

/** Normalises a native reply so one malformed field cannot poison the chip row. */
export function normalizeStorageVolumes(value: unknown): StorageVolumeInfo[] {
  const list = value && typeof value === 'object' && Array.isArray((value as { volumes?: unknown }).volumes)
    ? (value as { volumes: unknown[] }).volumes
    : Array.isArray(value) ? value : [];
  const result: StorageVolumeInfo[] = [];
  const seen = new Set<string>();
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const record = raw as Record<string, unknown>;
    const id = text(record.id);
    if (!id || seen.has(id)) continue;
    const kind = VOLUME_KINDS.includes(record.kind as VolumeKind) ? record.kind as VolumeKind : 'unknown';
    const state = VOLUME_STATES.includes(record.state as VolumeState) ? record.state as VolumeState : 'unreadable';
    result.push({
      id,
      label: text(record.label) || (kind === 'internal' ? INTERNAL_VOLUME.label : 'SD card'),
      kind,
      state,
      rootPath: text(record.rootPath) || undefined,
      description: text(record.description) || undefined,
      isPrimary: record.isPrimary === true,
      totalBytes: bytes(record.totalBytes),
      freeBytes: bytes(record.freeBytes),
      usedBytes: bytes(record.usedBytes),
    });
    seen.add(id);
  }
  if (!result.some((volume) => volume.id === INTERNAL_VOLUME.id)) result.unshift(INTERNAL_VOLUME);
  return result;
}

/** Legacy `metadata.volume` used external_primary for internal and a UUID for SD. */
export function legacyVolumeId(volume: unknown): string | null {
  const raw = text(volume);
  if (!raw) return null;
  if (raw === 'external_primary' || raw.startsWith('external_primary/') || raw === 'primary') return INTERNAL_VOLUME.id;
  if (raw === 'allowed-folder' || raw.startsWith('content://')) return ALLOWED_FOLDER_VOLUME.id;
  return raw;
}

export function volumeIdOf(item: OgItem): string {
  const explicit = text(item.metadata.volumeId);
  if (explicit) return explicit;
  if (item.metadata.source === 'documentTree' || item.metadata.source === 'documentTreeFiles') {
    return ALLOWED_FOLDER_VOLUME.id;
  }
  return legacyVolumeId(item.metadata.volume) ?? INTERNAL_VOLUME.id;
}

export function volumeKindOf(item: OgItem): VolumeKind {
  const explicit = item.metadata.volumeKind;
  if (VOLUME_KINDS.includes(explicit as VolumeKind)) return explicit as VolumeKind;
  const id = volumeIdOf(item);
  if (id === INTERNAL_VOLUME.id) return 'internal';
  if (id === ALLOWED_FOLDER_VOLUME.id) return 'allowed-folder';
  return 'sd';
}

export function volumeLabelOf(item: OgItem, volumes: StorageVolumeInfo[]): string {
  const id = volumeIdOf(item);
  const known = volumes.find((volume) => volume.id === id);
  if (known) return known.label;
  const stored = text(item.metadata.volumeLabel);
  if (stored) return stored;
  if (id === INTERNAL_VOLUME.id) return INTERNAL_VOLUME.label;
  if (id === ALLOWED_FOLDER_VOLUME.id) return ALLOWED_FOLDER_VOLUME.label;
  return 'SD card';
}

/**
 * The chip row always has Internal storage; Allowed folders appears only when
 * the library actually contains a SAF-granted item. Legacy UUIDs get an
 * honest "SD card" label instead of a raw identifier.
 */
export function volumesForItems(items: OgItem[], native: StorageVolumeInfo[]): StorageVolumeInfo[] {
  const volumes = native.length > 0 ? [...native] : [INTERNAL_VOLUME];
  const byId = new Map(volumes.map((volume) => [volume.id, volume]));
  let hasAllowed = byId.has(ALLOWED_FOLDER_VOLUME.id);
  for (const item of items) {
    const id = volumeIdOf(item);
    if (id === ALLOWED_FOLDER_VOLUME.id) hasAllowed = true;
    if (byId.has(id)) continue;
    if (id === INTERNAL_VOLUME.id) continue;
    const discovered: StorageVolumeInfo = {
      id,
      label: text(item.metadata.volumeLabel) || 'SD card',
      kind: volumeKindOf(item),
      state: 'mounted',
      isPrimary: false,
    };
    volumes.push(discovered);
    byId.set(id, discovered);
  }
  if (hasAllowed && !byId.has(ALLOWED_FOLDER_VOLUME.id)) volumes.push(ALLOWED_FOLDER_VOLUME);
  return volumes;
}

export function countByVolume(items: OgItem[], volumes: StorageVolumeInfo[]): Array<StorageVolumeInfo & { count: number }> {
  const counts = new Map<string, number>();
  for (const item of items) {
    const id = volumeIdOf(item);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return volumes
    .map((volume) => ({ ...volume, count: counts.get(volume.id) ?? 0 }))
    .filter((volume) => volume.count > 0 || volume.isPrimary || volume.kind === 'sd');
}

/** Directory part of a scanned path, tolerant of older items that stored a filename. */
export function directoryOf(item: OgItem): string {
  let parts = text(item.metadata.relativePath).replace(/\\/g, '/').split('/').filter(Boolean);
  const last = parts[parts.length - 1] ?? '';
  if (last && (last === item.title || /\.[a-z0-9]{1,5}$/i.test(last))) parts = parts.slice(0, -1);
  return parts.join('/');
}

/** A selected folder includes its descendants, not just exact matches. */
export function matchesFolder(item: OgItem, path: string): boolean {
  if (!path) return true;
  const actual = directoryOf(item);
  return actual === path || actual.startsWith(`${path}/`);
}

export interface FolderNode {
  path: string;
  name: string;
  count: number;
  children: FolderNode[];
}

/** Builds a browsable folder tree from the relative paths the scanner already records. */
export function buildFolderTree(items: OgItem[]): FolderNode[] {
  const root: FolderNode = { path: '', name: 'All folders', count: 0, children: [] };
  const nodes = new Map<string, FolderNode>([['', root]]);
  for (const item of items) {
    root.count += 1;
    const parts = directoryOf(item).split('/').filter(Boolean);
    let parent = root;
    let path = '';
    for (const part of parts) {
      path = path ? `${path}/${part}` : part;
      let node = nodes.get(path);
      if (!node) {
        node = { path, name: part, count: 0, children: [] };
        nodes.set(path, node);
        parent.children.push(node);
      }
      node.count += 1;
      parent = node;
    }
  }
  const sort = (node: FolderNode): FolderNode => ({
    ...node,
    children: node.children
      .map(sort)
      .sort((left, right) => right.count - left.count || left.name.localeCompare(right.name)),
  });
  return sort(root).children;
}

/** Finds the current directory in a tree, for breadcrumb-style browsing. */
export function folderNodeAt(nodes: FolderNode[], path: string): FolderNode | null {
  if (!path) return { path: '', name: 'All folders', count: 0, children: nodes };
  for (const node of nodes) {
    if (node.path === path) return node;
    const found = folderNodeAt(node.children, path);
    if (found) return found;
  }
  return null;
}

/** Files that live directly in the current folder, not in its children. */
export function filesInFolder(items: OgItem[], path: string): OgItem[] {
  return items
    .filter((item) => directoryOf(item) === path)
    .sort((left, right) => left.title.localeCompare(right.title));
}
