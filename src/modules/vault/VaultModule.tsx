import { useState, type FormEvent } from 'react';
import { FolderInput, FolderOutput, Lock, ShieldCheck } from 'lucide-react';
import type { OgItem } from '../../types/OgItem';
import { useVaultStore } from '../../store/useVaultStore';

interface VaultModuleProps {
  items: OgItem[];
  loading: boolean;
  upsertItem: (item: OgItem) => Promise<void>;
}

export function VaultModule({ items, loading, upsertItem }: VaultModuleProps) {
  const [passphrase, setPassphrase] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const enabled = useVaultStore((s) => s.enabled);
  const unlocked = useVaultStore((s) => s.unlocked);
  const setupVault = useVaultStore((s) => s.setup);
  const unlockVault = useVaultStore((s) => s.unlock);
  const lockVault = useVaultStore((s) => s.lock);

  const vaultItems = items.filter((item) => item.flags.vault);
  const candidates = items.filter((item) => !item.flags.vault);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (!enabled) await setupVault(passphrase);
      else if (!(await unlockVault(passphrase))) setError('Wrong passphrase.');
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
      setPassphrase('');
    }
  };

  const move = async (item: OgItem, vault: boolean) => {
    setBusy(true);
    try {
      await upsertItem({ ...item, flags: { ...item.flags, vault } });
    } finally {
      setBusy(false);
    }
  };

  if (!enabled || !unlocked) {
    return (
      <div className="mx-auto flex h-full w-full max-w-md flex-col items-center justify-center gap-5 px-6 text-center">
        <span className="flex size-14 items-center justify-center rounded-2xl bg-accent-soft text-accent-ink">
          <ShieldCheck size={26} aria-hidden="true" />
        </span>
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{enabled ? 'Your vault is locked' : 'Create your private vault'}</h1>
          <p className="mt-2 text-sm text-[var(--muted)]">
            {enabled
              ? 'Enter your vault passphrase to see what is inside.'
              : 'A separate passphrase protects your most private items. It is never stored — losing it means losing access.'}
          </p>
        </div>
        <form onSubmit={submit} className="flex w-full flex-col gap-3">
          <input
            type="password"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            placeholder={enabled ? 'Vault passphrase' : 'Choose a passphrase'}
            aria-label={enabled ? 'Vault passphrase' : 'New vault passphrase'}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-4 py-3 text-sm outline-none focus:border-[var(--accent)]"
          />
          <button
            type="submit"
            disabled={busy || passphrase.length === 0}
            className="min-h-11 rounded-xl bg-[var(--accent)] px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
          >
            {enabled ? 'Unlock vault' : 'Create vault'}
          </button>
        </form>
        {error && <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}
      </div>
    );
  }

  return (
    <div className="mx-auto flex h-full w-full max-w-3xl flex-col gap-5 overflow-y-auto px-4 py-6 pb-[calc(var(--space-16)+var(--space-10)+var(--safe-area-bottom))] sm:px-6">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Private vault</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {vaultItems.length} item{vaultItems.length === 1 ? '' : 's'} hidden from every other surface.
          </p>
        </div>
        <button
          type="button"
          onClick={lockVault}
          className="flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-[var(--border)] px-4 text-sm font-medium hover:bg-[var(--hover)]"
        >
          <Lock size={16} aria-hidden="true" /> Lock now
        </button>
      </header>

      <div>
        <button
          type="button"
          onClick={() => setPickerOpen((open) => !open)}
          disabled={loading}
          className="flex min-h-11 items-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-sm font-semibold text-white disabled:opacity-50"
        >
          <FolderInput size={16} aria-hidden="true" /> Move items in
        </button>
      </div>

      {pickerOpen && (
        <section aria-label="Items available to move into the vault" className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3">
          {candidates.length === 0 ? (
            <p className="px-2 py-4 text-sm text-[var(--muted)]">Everything already lives in the vault.</p>
          ) : (
            <ul className="divide-y divide-[var(--border)]">
              {candidates.map((item) => (
                <li key={item.id} className="flex items-center gap-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{item.title}</p>
                    <p className="text-xs text-[var(--muted)]">{item.kind}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void move(item, true)}
                    disabled={busy}
                    className="min-h-11 rounded-lg px-3 text-sm font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-soft)] disabled:opacity-50"
                  >
                    Move in
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {vaultItems.length === 0 ? (
        <section className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-[var(--border-2)] px-6 py-12 text-center">
          <ShieldCheck size={24} className="text-[var(--muted)]" aria-hidden="true" />
          <p className="text-sm font-medium">The vault is empty</p>
          <p className="max-w-sm text-sm text-[var(--muted)]">
            Move in anything you want kept behind its own passphrase. It disappears from Home, Files, Music and Movies instantly.
          </p>
        </section>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {vaultItems.map((item) => (
            <li key={item.id} className="flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{item.title}</p>
                <p className="text-xs text-[var(--muted)]">{item.kind}</p>
              </div>
              <button
                type="button"
                onClick={() => void move(item, false)}
                disabled={busy}
                className="flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-[var(--border)] px-3 text-sm font-medium hover:bg-[var(--hover)] disabled:opacity-50"
              >
                <FolderOutput size={16} aria-hidden="true" /> Move out
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
