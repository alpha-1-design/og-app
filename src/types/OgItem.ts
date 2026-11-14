export type ItemKind = 'note' | 'audio' | 'video' | 'document' | 'image' | 'archive';

export interface OgItem {
  id: string;
  kind: ItemKind;
  title: string;
  mime: string;
  size: number;
  blobKey: string | null;
  sourcePath?: string;
  sourceDevice: string;
  createdAt: number;
  modifiedAt: number;
  tags: string[];
  collections: string[];
  organizationIds?: string[];
  flags: { pinned: boolean; hidden: boolean; vault: boolean; duplicateOf?: string };
  progress?: { pos: number; updatedAt: number };
  metadata: Record<string, unknown>;
}
