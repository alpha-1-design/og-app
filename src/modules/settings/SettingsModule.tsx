import { useEffect, useState } from 'react';
import { Monitor, Moon, Sun, type LucideIcon } from 'lucide-react';
import { useTheme, type Theme } from '../../hooks/useTheme';
import { useAppearanceStore } from '../../store/useAppearanceStore';
import { usePrivacyStore } from '../../store/usePrivacyStore';
import { useProfileStore } from '../../store/useProfileStore';
import { useAuthStore } from '../../store/useAuthStore';
import { useLibraryStore } from '../../store/useLibraryStore';
import { type ExposureWarnings } from '../../platform';
import { getPlatform } from '../../platform/runtime';
import { buildExposureWarnings, describePermission, NETWORK_PATHS } from '../../services/privacyAudit';
import { ProfileAvatar } from '../../components/profile/ProfileAvatar';

const THEME_OPTIONS: { id: Theme; label: string; description: string; icon: LucideIcon; preview: string }[] = [
  { id: 'light', label: 'Warm light', description: 'Soft paper, clear contrast', icon: Sun, preview: 'linear-gradient(135deg, #f8f6f0 0 58%, #e6e2d7 58%)' },
  { id: 'dark', label: 'Quiet dark', description: 'Low-glare, balanced surfaces', icon: Moon, preview: 'linear-gradient(135deg, #191a17 0 58%, #282a25 58%)' },
  { id: 'oled', label: 'OLED night', description: 'Deep black, easy on battery', icon: Monitor, preview: 'linear-gradient(135deg, #050606 0 58%, #141815 58%)' },
];

export function SettingsModule({ onOpenProfile, onOpenVault }: { onOpenProfile?: () => void; onOpenVault?: () => void }) {
  const { theme, setTheme } = useTheme();
  const saving = useAppearanceStore((state) => state.saving);
  const error = useAppearanceStore((state) => state.error);
  const profile = useProfileStore((state) => state.profile);
  const blockScreenshots = usePrivacyStore((state) => state.privacy.blockScreenshots);
  const setBlockScreenshots = usePrivacyStore((state) => state.setBlockScreenshots);
  const privateNotifications = usePrivacyStore((state) => state.privacy.privateNotifications);
  const setPrivateNotifications = usePrivacyStore((state) => state.setPrivateNotifications);
  const logout = useAuthStore((state) => state.logout);
  const itemCount = useLibraryStore((state) => state.items.length);
  const [warnings, setWarnings] = useState<ExposureWarnings | null>(null);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [auditError, setAuditError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      getPlatform().privacy.getExposureWarnings?.() ?? Promise.resolve(null),
      getPlatform().privacy.listDeclaredPermissions?.() ?? Promise.resolve([]),
    ])
      .then(([exposure, declared]) => {
        if (cancelled) return;
        setWarnings(exposure);
        setPermissions(declared);
      })
      .catch((error: unknown) => {
        if (!cancelled) setAuditError(error instanceof Error ? error.message : 'The privacy audit could not run.');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const exportLibrary = () => {
    const items = useLibraryStore.getState().items;
    const blob = new Blob([JSON.stringify({ exportedAt: Date.now(), items }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'og-library-export.json';
    link.click();
    URL.revokeObjectURL(url);
  };

  const exposureEntries = warnings ? buildExposureWarnings(warnings) : [];

  return (
    <div className="mx-auto flex h-full w-full max-w-3xl flex-col gap-7 overflow-y-auto px-4 py-6 pb-[calc(var(--space-16)+var(--safe-area-bottom))] text-[var(--text)] sm:px-6">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--accent-ink)]">Make it yours</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">A private library, tuned to your rhythm.</p>
      </header>

      <section aria-labelledby="profile-settings-heading" className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <ProfileAvatar avatarId={profile.avatarId} />
          <div className="min-w-0 flex-1">
            <h2 id="profile-settings-heading" className="text-sm font-semibold">Your profile</h2>
            <p className="truncate text-sm text-[var(--muted)]">{profile.displayName || 'Choose a name and avatar'}</p>
          </div>
          <button type="button" onClick={onOpenProfile} className="min-h-11 rounded-xl border border-[var(--border)] px-4 text-sm font-medium hover:bg-[var(--hover)]">
            Edit
          </button>
        </div>
      </section>

      <section aria-labelledby="appearance-heading" className="space-y-3">
        <div>
          <h2 id="appearance-heading" className="text-lg font-semibold">Appearance</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">Choose the atmosphere that feels right.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {THEME_OPTIONS.map(({ id, label, description, icon: Icon, preview }) => (
            <button
              key={id}
              type="button"
              aria-pressed={theme === id}
              onClick={() => void setTheme(id).catch(() => undefined)}
              className={`overflow-hidden rounded-2xl border text-left transition-colors ${theme === id ? 'border-[var(--accent-ink)] ring-1 ring-[var(--accent-ink)]' : 'border-[var(--border)] hover:border-[var(--border-2)]'}`}
            >
              <span className="block h-20 w-full" style={{ background: preview }} />
              <span className="block space-y-1 p-3">
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <Icon size={16} aria-hidden="true" /> {label}
                  {saving && theme === id && <span className="ml-auto text-xs text-[var(--muted)]">Saving…</span>}
                </span>
                <span className="block text-xs text-[var(--muted)]">{description}</span>
              </span>
            </button>
          ))}
        </div>
        {error && <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}
      </section>

      <section aria-labelledby="privacy-heading" className="space-y-2">
        <h2 id="privacy-heading" className="text-lg font-semibold">Privacy</h2>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-sm font-medium">Your library stays on this device.</p>
          <p className="mt-1 text-sm text-[var(--muted)]">oG does not require an account or cloud storage. Device folders are scanned only with the access you grant.</p>
        </div>
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="min-w-0">
            <p className="text-sm font-medium">Block screenshots & recordings</p>
            <p className="mt-1 text-sm text-[var(--muted)]">
              Android's secure flag: oG can't be captured, recorded, or shown in the recents preview. Applies instantly.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={blockScreenshots}
            onClick={() => void setBlockScreenshots(!blockScreenshots).catch(() => undefined)}
            className={`relative h-7 w-12 flex-none rounded-full transition-colors ${blockScreenshots ? 'bg-[var(--accent)]' : 'bg-[var(--surface-3)]'}`}
          >
            <span
              className={`absolute top-0.5 size-6 rounded-full bg-white shadow transition-transform ${blockScreenshots ? 'translate-x-5' : 'translate-x-0.5'}`}
            />
          </button>
        </div>
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="min-w-0">
            <p className="text-sm font-medium">Private lock-screen notifications</p>
            <p className="mt-1 text-sm text-[var(--muted)]">
              Hide reminder titles and body text on the lock screen; content appears only after unlocking.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={privateNotifications}
            onClick={() => void setPrivateNotifications(!privateNotifications).catch(() => undefined)}
            className={`relative h-7 w-12 flex-none rounded-full transition-colors ${privateNotifications ? 'bg-[var(--accent)]' : 'bg-[var(--surface-3)]'}`}
          >
            <span
              className={`absolute top-0.5 size-6 rounded-full bg-white shadow transition-transform ${privateNotifications ? 'translate-x-5' : 'translate-x-0.5'}`}
            />
          </button>
        </div>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-sm font-medium">Exposure warnings</p>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Signals oG can honestly observe about this device. Nothing here leaves your phone.
          </p>
          {auditError && <p className="mt-2 text-xs text-[var(--danger)]">{auditError}</p>}
          {!warnings && !auditError && <p className="mt-3 text-sm text-[var(--muted)]">Scanning…</p>}
          {exposureEntries.length > 0 && (
            <ul className="mt-3 space-y-2">
              {exposureEntries.map((entry) => (
                <li
                  key={entry.text}
                  className={`rounded-lg px-3 py-2 text-sm ${
                    entry.level === 'caution' ? 'bg-[var(--danger-soft)] text-[var(--danger)]' : 'bg-[var(--surface-2)] text-[var(--muted)]'
                  }`}
                >
                  {entry.text}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-sm font-medium">Permission audit</p>
          <p className="mt-1 text-sm text-[var(--muted)]">Every Android permission this app declares, and why it exists.</p>
          {permissions.length === 0 && !auditError && <p className="mt-3 text-sm text-[var(--muted)]">Reading permissions…</p>}
          {permissions.length > 0 && (
            <ul className="mt-3 divide-y divide-[var(--border)]">
              {permissions.map((name) => {
                const info = describePermission(name);
                return (
                  <li key={name} className="py-2">
                    <p className="text-sm font-medium">{info.label}</p>
                    <p className="mt-0.5 text-xs text-[var(--muted)]">{info.reason}</p>
                    <p className="mt-0.5 break-all font-mono text-[10px] text-[var(--muted)]">{name}</p>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-sm font-medium">Network audit</p>
          <p className="mt-1 text-sm text-[var(--muted)]">What could ever leave this device, and why.</p>
          <ul className="mt-3 space-y-2">
            {NETWORK_PATHS.map((entry) => (
              <li key={entry.text} className="rounded-lg bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--muted)]">
                {entry.text}
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-sm font-medium">Data inventory & export</p>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Everything lives in on-device storage: library items, notes, attachments, settings and scheduled reminders. Vault keys never touch disk.
          </p>
          <div className="mt-3 flex items-center gap-3">
            <span className="font-mono text-sm tabular-nums text-[var(--muted)]">{itemCount} items stored locally</span>
            <button
              type="button"
              onClick={exportLibrary}
              className="min-h-11 rounded-xl border border-[var(--border)] px-4 text-sm font-medium hover:bg-[var(--hover)]"
            >
              Export library JSON
            </button>
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--danger)] bg-[var(--surface)] p-4">
          <div className="min-w-0">
            <p className="text-sm font-medium text-[var(--danger)]">Panic lock</p>
            <p className="mt-1 text-sm text-[var(--muted)]">
              Instantly locks the app and clears in-memory vault keys. No data is deleted.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="min-h-11 shrink-0 rounded-xl border border-[var(--danger)] px-4 text-sm font-medium text-[var(--danger)] hover:bg-[var(--hover)]"
          >
            Lock now
          </button>
        </div>
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="min-w-0">
            <p className="text-sm font-medium">Private vault</p>
            <p className="mt-1 text-sm text-[var(--muted)]">Keep sensitive items behind a separate passphrase.</p>
          </div>
          <button
            type="button"
            onClick={onOpenVault}
            disabled={!onOpenVault}
            className="min-h-11 shrink-0 rounded-xl border border-[var(--border)] px-4 text-sm font-medium hover:bg-[var(--hover)] disabled:opacity-50"
          >
            Open
          </button>
        </div>
      </section>
    </div>
  );
}
