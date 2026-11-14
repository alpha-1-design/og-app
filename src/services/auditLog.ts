import type { DatabaseApi } from '../platform';

export interface AuditEntry {
  at: number;
  action: string;
  itemId?: string;
  detail: string;
}

const STORE = 'app-settings';
const ID = 'audit-log';
const MAX_ENTRIES = 200;

export async function loadAudit(database: DatabaseApi): Promise<AuditEntry[]> {
  const record = await database.get<{ entries: AuditEntry[] }>(STORE, ID);
  return record?.entries ?? [];
}

/** Append-only, newest-last, capped so the record stays cheap to persist. */
export async function appendAudit(database: DatabaseApi, entry: Omit<AuditEntry, 'at'>): Promise<AuditEntry[]> {
  const log = await loadAudit(database);
  const next = [...log, { ...entry, at: Date.now() }].slice(-MAX_ENTRIES);
  await database.put(STORE, { id: ID, entries: next });
  return next;
}