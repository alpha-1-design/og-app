import { describe, expect, it } from 'vitest';
import type { DatabaseApi } from '../../platform';
import { appendAudit, loadAudit } from '../auditLog';

function memoryDatabase(initial: Record<string, unknown> = {}): DatabaseApi {
  const table = new Map(Object.entries(initial));
  return {
    get: async <T>(store: string, id: string) => table.get(`${store}/${id}`) as T | undefined,
    put: async <T>(store: string, value: T) => {
      table.set(`${store}/${(value as { id: string }).id}`, value);
    },
    remove: async (store: string, id: string) => {
      table.delete(`${store}/${id}`);
    },
    all: async <T>() => [...table.values()] as T[],
  };
}

describe('audit log', () => {
  it('starts empty', async () => {
    expect(await loadAudit(memoryDatabase())).toEqual([]);
  });

  it('appends entries with timestamps', async () => {
    const db = memoryDatabase();
    await appendAudit(db, { action: 'quarantine', itemId: 'a', detail: 'executable-type:exe' });
    const log = await appendAudit(db, { action: 'restore', itemId: 'a', detail: '' });
    expect(log).toHaveLength(2);
    expect(typeof log[0].at).toBe('number');
  });

  it('caps the retained history', async () => {
    const db = memoryDatabase();
    for (let index = 0; index < 205; index += 1) {
      await appendAudit(db, { action: 'scan', detail: String(index) });
    }
    const log = await loadAudit(db);
    expect(log).toHaveLength(200);
    expect(log[199].detail).toBe('204');
  });
});