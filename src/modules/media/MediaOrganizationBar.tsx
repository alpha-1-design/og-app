import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { MediaOrganization, MediaOrganizationKind } from '../../types/MediaOrganization';

interface MediaOrganizationBarProps {
  organizations: MediaOrganization[];
  activeId: string;
  onSelect: (id: string) => void;
  onCreate: (name: string, kind: MediaOrganizationKind) => Promise<MediaOrganization>;
  onRemove: (id: string) => Promise<void>;
}

const kindLabels: Record<MediaOrganizationKind, string> = {
  space: 'Space',
  collection: 'Collection',
  category: 'Category',
};

export function MediaOrganizationBar({ organizations, activeId, onSelect, onCreate, onRemove }: MediaOrganizationBarProps) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<MediaOrganizationKind>('collection');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const manageButton = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!dialogOpen) return;
    const trigger = manageButton.current;
    nameInput.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setDialogOpen(false);
        return;
      }
      if (event.key !== 'Tab' || !dialog.current) return;
      const focusable = Array.from(dialog.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled])',
      ));
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      trigger?.focus();
    };
  }, [dialogOpen]);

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

  return (
    <div className="mt-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-medium text-[var(--muted)]">Your organization</p>
        <button ref={manageButton} type="button" onClick={() => setDialogOpen(true)} className="min-h-11 shrink-0 rounded-lg px-3 text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--hover)]">
          Manage
        </button>
      </div>
      <div role="group" aria-label="Filter by your spaces, collections, and categories" className="mt-1 flex gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          aria-pressed={!activeId}
          onClick={() => onSelect('')}
          className={`min-h-11 shrink-0 rounded-full border px-3 text-sm ${!activeId ? 'border-[var(--accent-ink)] bg-[var(--surface-2)] text-[var(--text)]' : 'border-[var(--border)] text-[var(--muted)] hover:bg-[var(--hover)]'}`}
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
            className={`min-h-11 shrink-0 rounded-full border px-3 text-sm ${activeId === organization.id ? 'border-[var(--accent-ink)] bg-[var(--surface-2)] text-[var(--text)]' : 'border-[var(--border)] text-[var(--muted)] hover:bg-[var(--hover)]'}`}
          >
            <span className="mr-1 text-[var(--muted)]">{kindLabels[organization.kind]}</span>
            {organization.name}
          </button>
        ))}
      </div>

      {dialogOpen && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-[var(--scrim)] sm:items-center sm:p-6">
          <section ref={dialog} role="dialog" aria-modal="true" aria-labelledby="organization-title" className="max-h-[90dvh] w-full overflow-y-auto rounded-t-2xl border-t border-[var(--border)] bg-[var(--surface)] p-5 pb-[var(--safe-area-bottom)] sm:max-w-lg sm:rounded-2xl sm:border sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">Make it yours</p>
                <h2 id="organization-title" className="text-xl font-semibold">Spaces & categories</h2>
              </div>
              <button type="button" aria-label="Close organization manager" onClick={() => setDialogOpen(false)} className="min-h-12 min-w-12 rounded-lg text-[var(--muted)] hover:bg-[var(--hover)]">×</button>
            </div>
            <p className="mb-5 text-sm text-[var(--muted)]">Personal labels, stored on this device. They only organize your library.</p>
            <form onSubmit={(event) => void createOrganization(event)} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
              <label className="sr-only" htmlFor="organization-name">Name</label>
              <input ref={nameInput} id="organization-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Weekend listening" className="min-h-12 min-w-0 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring-color)]" />
              <label className="sr-only" htmlFor="organization-kind">Type</label>
              <select id="organization-kind" value={kind} onChange={(event) => setKind(event.target.value as MediaOrganizationKind)} className="min-h-12 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 text-sm">
                <option value="space">Space</option>
                <option value="collection">Collection</option>
                <option value="category">Category</option>
              </select>
              <button type="submit" disabled={saving || !name.trim()} className="min-h-12 rounded-lg bg-[var(--accent-ink)] px-4 text-sm font-semibold text-[var(--bg)] disabled:opacity-50 sm:col-span-2">
                {saving ? 'Saving…' : `Create ${kind}`}
              </button>
            </form>
            {error && <p role="alert" className="mt-3 text-sm text-[var(--danger)]">{error}</p>}
            <div className="mt-5 space-y-2">
              {(['space', 'collection', 'category'] as const).map((group) => {
                const entries = organizations.filter((organization) => organization.kind === group);
                if (!entries.length) return null;
                return (
                  <section key={group} aria-label={`${kindLabels[group]}s`}>
                    <h3 className="mb-1 text-xs font-medium text-[var(--muted)]">{kindLabels[group]}s</h3>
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
          </section>
        </div>
      )}
    </div>
  );
}
