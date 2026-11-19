export { NotesModule } from './NotesModule';
export {
  WELCOME_BODY,
  MemoryNotesStorage,
  createDatabaseNotesStorage,
  createNotesDataSource,
} from './notesDataSource';
export type { NotesDataSourceOptions } from './notesDataSource';
export { useNotes } from './useNotes';
export {
  ATTACHMENT_LIMIT_REACHED,
  ATTACHMENT_TOO_LARGE,
  MAX_ATTACHMENTS,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENT_CHARS,
  addAttachment,
  attachmentDataBytes,
  makeAttachment,
  normalizeAttachments,
} from './attachments';
export type { Attachment, AttachmentKind, AttachmentResult } from './attachments';
export type {
  FocusScope,
  NoteFilter,
  NoteInput,
  NotePatch,
  NoteSort,
  NotesDataSource,
  NotesModuleProps,
  NotesStorage,
  ToastMessage,
} from './notes.types';
