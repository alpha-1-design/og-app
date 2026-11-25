import { useState, type FormEvent } from 'react';
import type { MediaOrganization, MediaOrganizationKind } from '../../types/MediaOrganization';
import { Sheet } from '../../components/ui/Sheet';

interface MediaOrganizationBarProps {
  organizations: MediaOrganization[];
  activeId: string;
  onSelect: (id: string) => void;
  onCreate: (name: string, kind: MediaOrganizationKind) => Promise<MediaOrganization>;
  onRemove: (id: string) => Promise<void>;
  /** Embedded chips join the single music filter strip instead of making their own row. */
  embedded?: boolean;
  /** Active-state classes supplied by the owning surface. */
  activeChipClass?: string;
}

const kindPlurals: Record<MediaOrganizationKind, string> = {
  space: 'Spaces',
  collection: 'Collections',
  category: 'Categories',
};

const kindLabels: Record<MediaOrganizationKind, string> = {
  space: 'Space',
  collection: 'Collection',
  category: 'Category',
};

export function MediaOrganizationBar({
  organizations,
  activeId,
  onSelect,
  onCreate,
  onRemove,
  embedded = false,
  activeChipClass = 'border-[var(--accent-ink)] bg-[var(--surface-2)] text-[var(--text)]',
}: MediaOrganizationBarProps) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<MediaOrganizationKind>('collection');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const createOrganization = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onCreate(name, kind);
      setName('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSaving(false);
    }
  };

  const removeOrganization = async (organization: MediaOrganization) => {
    try {
      await onRemove(organization.id);
      if (activeId === organization.id) onSelect('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const chipClass = (active: boolean) =>
    `min-h-11 shrink-0 rounded-full border px-3 text-sm ${active ? activeChipClass : 'border-[var(--border)] text-[var(--muted)] hover:bg-[var(--hover)]'}`;

  const chips = (
    <>
      <button
        type="button"
        aria-pressed={!activeId}
        onClick={() => onSelect('')}
        className={chipClass(!activeId)}
      >
        All media
      </button>
      {organizations.map((organization) => (
        <button
          key={organization.id}
          type="button"
          aria-label={`Filter to ${kindLabels[organization.kind].toLowerCase()} ${organization.name}`}
          aria-pressed={activeId === organization.id}
          onClick={() => onSelect(organization.id)}
          className={chipClass(activeId === organization.id)}
        >
          <span className="mr-1 text-[var(--muted)]">{kindLabels[organization.kind]}</span>
          {organization.name}
        </button>
      ))}
      {embedded && (
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setDialogOpen(true)}
          className="min-h-11 shrink-0 rounded-full border border-dashed border-[var(--border)] px-3 text-sm text-[var(--muted)] hover:bg-[var(--hover)]"
        >
          Manage
        </button>
      )}
    </>
  );

  const manager = dialogOpen && (
    <Sheet labelledBy="organization-title" onClose={() => setDialogOpen(false)} size="compact">
      <div className="p-5 sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Make it yours</p>
            <h2 id="organization-title" className="text-xl font-semibold">Spaces & categories</h2>
          </div>
          <button type="button" aria-label="Close organization manager" onClick={() => setDialogOpen(false)} className="flex size-11 items-center justify-center rounded-xl text-[var(--muted)] hover:bg-[var(--hover)]">×</button>
        </div>
        <p className="mb-5 text-sm text-[var(--muted)]">Personal labels, stored on this device. They only organize your library.</p>
        <form onSubmit={(event) => void createOrganization(event)} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
          <label className="sr-only" htmlFor="organization-name">Name</label>
          <input autoFocus id="organization-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Weekend listening" className="min-h-12 min-w-0 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring-color)]" />
          <label className="sr-only" htmlFor="organization-kind">Type</label>
          <select id="organization-kind" value={kind} onChange={(event) => setKind(event.target.value as MediaOrganizationKind)} className="min-h-12 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-sm">
            <option value="space">Space</option>
            <option value="collection">Collection</option>
            <option value="category">Category</option>
          </select>
          <button type="submit" disabled={saving || !name.trim()} className="min-h-12 rounded-lg og-glass-btn px-4 text-sm font-semibold text-[var(--bg)] disabled:opacity-50 sm:col-span-2">
            {saving ? 'Saving…' : `Create ${kind}`}
          </button>
        </form>
        {error && <p role="alert" className="mt-3 text-sm text-[var(--danger)]">{error}</p>}
        <div className="mt-5 space-y-2">
          {(['space', 'collection', 'category'] as const).map((group) => {
            const entries = organizations.filter((organization) => organization.kind === group);
            if (!entries.length) return null;
            return (
              <section key={group} aria-label={kindPlurals[group]}>
                <h3 className="mb-1 text-xs font-medium text-[var(--muted)]">{kindPlurals[group]}</h3>
                <ul className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)]">
                  {entries.map((organization) => (
                    <li key={organization.id} className="flex min-h-12 items-center justify-between gap-3 px-3 py-1">
                      <span className="truncate text-sm">{organization.name}</span>
                      <button type="button" aria-label={`Remove ${kindLabels[group].toLowerCase()} ${organization.name}`} onClick={() => void removeOrganization(organization)} className="min-h-11 shrink-0 rounded-md px-3 text-sm text-[var(--danger)] hover:bg-[var(--hover)]">
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      </div>
    </Sheet>
  );

  if (embedded) return <div className="contents">{chips}{manager}</div>;

  return (
    <div className="mt-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-medium text-[var(--muted)]">Your organization</p>
        <button type="button" onClick={() => setDialogOpen(true)} className="min-h-11 shrink-0 rounded-lg px-3 text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--hover)]">
          Manage
        </button>
      </div>
      <div role="group" aria-label="Filter by your spaces, collections, and categories" className="no-scrollbar mt-1 flex gap-2 overflow-x-auto pb-1">
        {chips}
      </div>
      {manager}
    </div>
  );
}
