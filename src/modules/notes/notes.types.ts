import type { OgItem } from '../../types/OgItem';

export type NoteSort = 'edited' | 'created' | 'title';
export type NoteFilter = 'all' | 'trash';
export type FocusScope = 'paragraph' | 'sentence' | 'typewriter';

export interface NoteInput {
  title?: string;
  body: string;
  tags?: string[];
  pinned?: boolean;
  metadata?: Record<string, unknown>;
}

export interface NotePatch {
  title?: string;
  body?: string;
  tags?: string[];
  pinned?: boolean;
  hidden?: boolean;
  metadata?: Record<string, unknown>;
}

export interface NotesDataSource {
  list(): Promise<OgItem[]>;
  get(id: string): Promise<OgItem | undefined>;
  create(input: NoteInput): Promise<OgItem>;
  update(id: string, patch: NotePatch): Promise<OgItem>;
  remove(id: string): Promise<void>;
}

export interface NotesStorage {
  load(): Promise<OgItem[]>;
  persist(items: OgItem[]): Promise<void>;
  isSeeded?(): Promise<boolean>;
  markSeeded?(): Promise<void>;
}

export interface ToastMessage {
  id: number;
  text: string;
  actionLabel?: string;
  onAction?: () => void;
}

export interface NotesModuleProps {
  dataSource?: NotesDataSource;
  initialNoteId?: string;
  onItemOpened?: () => void;
  className?: string;
}
