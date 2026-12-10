import { useEffect, useState } from 'react';
import { ArrowLeft, ChevronRight, Fingerprint, Globe2, Lock, Monitor, Moon, Palette, Sun, type LucideIcon } from 'lucide-react';
import { useTheme, type Theme } from '../../hooks/useTheme';
import { useAppearanceStore } from '../../store/useAppearanceStore';
import { useLookupStore } from '../../store/useLookupStore';
import { usePrivacyStore } from '../../store/usePrivacyStore';
import { useProfileStore } from '../../store/useProfileStore';
import { useAuthStore } from '../../store/useAuthStore';
import { useLibraryStore } from '../../store/useLibraryStore';
import { type ExposureWarnings } from '../../platform';
import { getPlatform } from '../../platform/runtime';
import { buildExposureWarnings, describePermission, NETWORK_PATHS } from '../../services/privacyAudit';
import { COVER_STYLES, COVER_STYLE_LABELS, generateCoverDataUrl } from '../../services/coverArt';
import type { OgItem } from '../../types/OgItem';
import { ProfileAvatar } from '../../components/profile/ProfileAvatar';
import { Switch } from '../../components/ui/Switch';
import { StorageSection } from '../../components/settings/StorageSection';
import { AboutSection } from '../../components/settings/AboutSection';
import { WhatsNewSection } from '../../components/settings/WhatsNewSection';
import { OtherProductsSection } from '../../components/settings/OtherProductsSection';
import type { Module } from '../../store/useOgStore';

const THEME_OPTIONS: { id: Theme; label: string; icon: LucideIcon; preview: string }[] = [
  { id: 'light', label: 'Warm light', icon: Sun, preview: 'linear-gradient(135deg, #f8f6f0 0 58%, #e6e2d7 58%)' },
  { id: 'dark', label: 'Quiet dark', icon: Moon, preview: 'linear-gradient(135deg, #191a17 0 58%, #282a25 58%)' },
  { id: 'oled', label: 'OLED night', icon: Monitor, preview: 'linear-gradient(135deg, #050606 0 58%, #141815 58%)' },
];

const COVER_PREVIEW: OgItem = {
  id: 'cover-style-preview',
  kind: 'audio',
  title: 'Night Drive',
  mime: 'audio/mpeg',
  size: 1,
  blobKey: null,
  sourceDevice: 'preview',
  createdAt: 0,
  modifiedAt: 0,
  tags: [],
  collections: [],
  flags: { pinned: false, hidden: false, vault: false },
  metadata: {},
};

function SectionHeading({ id, title }: { id: string; title: string }) {
  return (
    <h2 id={id} className="og-section-label text-sm text-[var(--muted-2)]">
      {title}
    </h2>
  );
}

export function SettingsModule({
  onOpenProfile,
  onOpenVault,
  onNavigate,
}: {
  onOpenProfile?: () => void;
  onOpenVault?: () => void;
  onNavigate?: (module: Module) => void;
}) {
  const { theme, setTheme } = useTheme();
  const saving = useAppearanceStore((state) => state.saving);
  const appearanceError = useAppearanceStore((state) => state.error);
  const coverStyle = useAppearanceStore((state) => state.coverStyle);
  const setCoverStyle = useAppearanceStore((state) => state.saveCoverStyle);
  const profile = useProfileStore((state) => state.profile);
  const blockScreenshots = usePrivacyStore((state) => state.privacy.blockScreenshots);
  const setBlockScreenshots = usePrivacyStore((state) => state.setBlockScreenshots);
  const privateNotifications = usePrivacyStore((state) => state.privacy.privateNotifications);
  const setPrivateNotifications = usePrivacyStore((state) => state.setPrivateNotifications);
  const logout = useAuthStore((state) => state.logout);
  const lockEnabled = useAuthStore((state) => state.lockEnabled);
  const setLockEnabled = useAuthStore((state) => state.setLockEnabled);
  const biometricEnabled = useAuthStore((state) => state.biometricEnabled);
  const biometricAvailable = useAuthStore((state) => state.biometricAvailable);
  const biometricChecked = useAuthStore((state) => state.biometricChecked);
  const setBiometricEnabled = useAuthStore((state) => state.setBiometricEnabled);
  const refreshBiometricAvailability = useAuthStore((state) => state.refreshBiometricAvailability);
  const itemCount = useLibraryStore((state) => state.items.length);
  const onlineLookup = useLookupStore((state) => state.onlineLookup);
  const lookupSaving = useLookupStore((state) => state.saving);
  const lookupError = useLookupStore((state) => state.error);
  const setOnlineLookup = useLookupStore((state) => state.setOnlineLookup);
  const loadLookup = useLookupStore((state) => state.load);
  const [biometricError, setBiometricError] = useState<string | null>(null);
  const [lockDisableOpen, setLockDisableOpen] = useState(false);
  const [disablePassphrase, setDisablePassphrase] = useState('');
  const [lockError, setLockError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<ExposureWarnings | null>(null);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [coverArtOpen, setCoverArtOpen] = useState(false);
  const [permissionError, setPermissionError] = useState<string | null>(null);

  useEffect(() => {
    void refreshBiometricAvailability();
  }, [refreshBiometricAvailability]);

  useEffect(() => {
    void loadLookup();
  }, [loadLookup]);

  const openAccess = async (target: 'app' | 'allFiles') => {
    setPermissionError(null);
    try {
      await getPlatform().privacy.openPermissionSettings?.(target);
    } catch (cause) {
      setPermissionError(cause instanceof Error ? cause.message : 'Android settings could not be opened.');
    }
  };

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
    const items = useLibraryStore.getState().items.filter((item) => !item.flags.vault);
    const blob = new Blob([JSON.stringify({ exportedAt: Date.now(), items }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'og-library-export.json';
    link.click();
    URL.revokeObjectURL(url);
  };

  const toggleBiometrics = async (enabled: boolean) => {
    setBiometricError(null);
    const changed = await setBiometricEnabled(enabled);
    if (!changed && enabled) setBiometricError('Biometric unlock could not be enabled on this device.');
  };

  const toggleLock = (enabled: boolean) => {
    setLockError(null);
    if (enabled) {
      void setLockEnabled(true);
      return;
    }
    // Disabling needs the current passphrase, so the form opens instead.
    setDisablePassphrase('');
    setLockDisableOpen(true);
  };

  const confirmDisableLock = async () => {
    const changed = await setLockEnabled(false, disablePassphrase);
    if (changed) {
      setLockDisableOpen(false);
      setDisablePassphrase('');
      return;
    }
    setLockError('That passphrase does not match this device.');
  };

  if (coverArtOpen) {
    return (
      <div className="og-stagger mx-auto flex h-full w-full max-w-3xl flex-col gap-6 overflow-y-auto px-4 py-6 pb-[calc(var(--space-16)+var(--space-10)+var(--safe-area-bottom))] text-[var(--text)] sm:px-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setCoverArtOpen(false)}
            aria-label="Back to settings"
            className="grid size-11 shrink-0 place-items-center rounded-xl border border-[var(--border)] text-[var(--text-2)] transition-colors hover:bg-[var(--hover)]"
          >
            <ArrowLeft size={18} aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <h1 className="text-lg font-semibold">Cover art</h1>
            <p className="text-xs text-[var(--muted)]">{COVER_STYLE_LABELS[coverStyle]}</p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {COVER_STYLES.map((style) => (
            <button
              key={style}
              type="button"
              aria-pressed={coverStyle === style}
              onClick={() => void setCoverStyle(style).catch(() => undefined)}
              className={`overflow-hidden rounded-2xl border text-left transition-colors ${
                coverStyle === style
                  ? 'border-[var(--accent-ink)] ring-1 ring-[var(--accent-ink)]'
                  : 'border-[var(--border)] hover:border-[var(--border-2)]'
              }`}
            >
              <img src={generateCoverDataUrl(COVER_PREVIEW, style)} alt="" aria-hidden="true" className="block aspect-[4/3] w-full object-cover" />
              <span className="flex items-center px-3 py-2.5 text-sm font-medium">
                {COVER_STYLE_LABELS[style]}
                {saving && coverStyle === style && <span className="ml-auto text-[10px] text-[var(--muted)]">…</span>}
              </span>
            </button>
          ))}
        </div>
        {appearanceError && (
          <p role="alert" className="text-sm text-[var(--danger)]">{appearanceError}</p>
        )}
      </div>
    );
  }

  const exposureEntries = warnings ? buildExposureWarnings(warnings) : [];
  const needsAttention = exposureEntries.filter((entry) => entry.level === 'caution');

  return (
    <div className="og-stagger mx-auto flex h-full w-full max-w-5xl flex-col gap-7 overflow-y-auto px-4 py-6 pb-[calc(var(--space-16)+var(--space-10)+var(--safe-area-bottom))] text-[var(--text)] sm:px-6">
      <h1 className="sr-only">Settings</h1>

      <button
        type="button"
        onClick={onOpenProfile}
        className="flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5 text-left transition-colors hover:bg-[var(--hover)]"
      >
        <ProfileAvatar avatarId={profile.avatarId} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{profile.displayName || 'Your profile'}</span>
          <span className="block truncate text-xs text-[var(--muted)]">Name, avatar and this device</span>
        </span>
        <ChevronRight size={17} className="shrink-0 text-[var(--muted-2)]" aria-hidden="true" />
      </button>

      <section aria-labelledby="appearance-heading" className="space-y-3">
        <SectionHeading id="appearance-heading" title="Appearance" />
        <div className="grid grid-cols-3 gap-2.5">
          {THEME_OPTIONS.map(({ id, label, icon: Icon, preview }) => (
            <button
              key={id}
              type="button"
              aria-pressed={theme === id}
              onClick={() => void setTheme(id).catch(() => undefined)}
              className={`overflow-hidden rounded-2xl border text-left transition-colors ${
                theme === id
                  ? 'border-[var(--accent-ink)] ring-1 ring-[var(--accent-ink)]'
                  : 'border-[var(--border)] hover:border-[var(--border-2)]'
              }`}
            >
              <span className="block h-14 w-full" style={{ background: preview }} />
              <span className="flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium">
                <Icon size={14} aria-hidden="true" /> {label}
                {saving && theme === id && <span className="ml-auto text-[10px] text-[var(--muted)]">…</span>}
              </span>
            </button>
          ))}
        </div>
        {appearanceError && (
          <p role="alert" className="text-sm text-[var(--danger)]">
            {appearanceError}
          </p>
        )}
      </section>

      <button
        type="button"
        onClick={() => setCoverArtOpen(true)}
        className="flex w-full items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5 text-left transition-colors hover:bg-[var(--hover)]"
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--surface-2)] text-[var(--muted)]">
          <Palette aria-hidden="true" size={18} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">Cover art</span>
          <span className="block truncate text-xs text-[var(--muted)]">{COVER_STYLE_LABELS[coverStyle]}</span>
        </span>
        <ChevronRight size={17} className="shrink-0 text-[var(--muted-2)]" aria-hidden="true" />
      </button>

      {typeof getPlatform().privacy.openPermissionSettings === 'function' && (
        <section aria-labelledby="access-heading" className="space-y-3">
          <SectionHeading id="access-heading" title="Device access" />
          <div className="divide-y divide-[var(--border)] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
            <button
              type="button"
              onClick={() => void openAccess('app')}
              className="flex w-full min-h-16 items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-[var(--hover)]"
            >
              <span className="min-w-0">
                <span className="block text-sm font-medium">Media access</span>
                <span className="mt-1 block text-xs leading-relaxed text-[var(--muted)]">
                  Change Android access for photos, videos, music and audio. Includes Allow all, Allow limited and Don&apos;t allow.
                </span>
              </span>
              <ChevronRight size={17} className="shrink-0 text-[var(--muted-2)]" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => void openAccess('allFiles')}
              className="flex w-full min-h-16 items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-[var(--hover)]"
            >
              <span className="min-w-0">
                <span className="block text-sm font-medium">All files access</span>
                <span className="mt-1 block text-xs leading-relaxed text-[var(--muted)]">
                  Open Android&apos;s All files access screen for documents, archives and folders outside your media library.
                </span>
              </span>
              <ChevronRight size={17} className="shrink-0 text-[var(--muted-2)]" aria-hidden="true" />
            </button>
          </div>
          {permissionError && (
            <p role="alert" className="text-xs text-[var(--danger)]">{permissionError}</p>
          )}
        </section>
      )}

      <section aria-labelledby="security-heading" className="space-y-3">
        <SectionHeading id="security-heading" title="Security" />
        <div className="divide-y divide-[var(--border)] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
          <div className="flex items-center justify-between gap-3 p-4">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-sm font-medium">
                <Lock size={15} aria-hidden="true" className="text-[var(--muted)]" /> Require passphrase to open OG
              </p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                {lockEnabled
                  ? 'OG asks for your passphrase (or biometrics) when it opens.'
                  : 'OG opens straight into your library. The vault keeps its own passphrase.'}
              </p>
              {lockDisableOpen && (
                <form
                  className="mt-3 flex flex-col gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void confirmDisableLock();
                  }}
                >
                  <input
                    type="password"
                    value={disablePassphrase}
                    onChange={(event) => setDisablePassphrase(event.target.value)}
                    placeholder="Current passphrase"
                    aria-label="Current passphrase"
                    autoComplete="current-password"
                    className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-4 py-3 text-sm outline-none focus:border-[var(--accent)]"
                  />
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={disablePassphrase.length === 0}
                      className="min-h-11 rounded-xl bg-[var(--danger)] px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Turn off
                    </button>
                    <button
                      type="button"
                      onClick={() => setLockDisableOpen(false)}
                      className="min-h-11 rounded-xl border border-[var(--border)] px-4 text-sm font-medium hover:bg-[var(--hover)]"
                    >
                      Cancel
                    </button>
                  </div>
                  {lockError && (
                    <p role="alert" className="text-xs text-[var(--danger)]">
                      {lockError}
                    </p>
                  )}
                </form>
              )}
            </div>
            <Switch
              checked={lockEnabled}
              label="Require passphrase to open OG"
              onChange={toggleLock}
            />
          </div>
          <div className="flex items-center justify-between gap-3 p-4">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-sm font-medium">
                <Fingerprint size={15} aria-hidden="true" className="text-[var(--muted)]" /> Unlock with biometrics
              </p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                {!lockEnabled
                  ? 'Enable the passphrase lock first.'
                  : !biometricChecked
                    ? 'Checking this device…'
                    : biometricAvailable
                      ? 'Open OG with your fingerprint or face.'
                      : 'No fingerprint or face is set up on this device.'}
              </p>
            </div>
            <Switch
              checked={biometricEnabled}
              disabled={!biometricAvailable || !lockEnabled}
              label="Unlock with biometrics"
              onChange={(enabled) => void toggleBiometrics(enabled)}
            />
          </div>
          <div className="flex items-center justify-between gap-3 p-4">
            <div className="min-w-0">
              <p className="text-sm font-medium">Block screenshots</p>
              <p className="mt-1 text-xs text-[var(--muted)]">OG can’t be captured, recorded, or previewed in recents.</p>
            </div>
            <Switch
              checked={blockScreenshots}
              label="Block screenshots and recordings"
              onChange={(enabled) => void setBlockScreenshots(enabled).catch(() => undefined)}
            />
          </div>
          <div className="flex items-center justify-between gap-3 p-4">
            <div className="min-w-0">
              <p className="text-sm font-medium">Hide notification previews</p>
              <p className="mt-1 text-xs text-[var(--muted)]">Reminder text stays hidden until you unlock.</p>
            </div>
            <Switch
              checked={privateNotifications}
              label="Private lock-screen notifications"
              onChange={(enabled) => void setPrivateNotifications(enabled).catch(() => undefined)}
            />
          </div>
          <button
            type="button"
            onClick={onOpenVault}
            disabled={!onOpenVault}
            className="flex w-full items-center justify-between gap-3 p-4 text-left transition-colors hover:bg-[var(--hover)] disabled:opacity-50"
          >
            <span className="min-w-0">
              <span className="block text-sm font-medium">Private vault</span>
              <span className="mt-1 block text-xs text-[var(--muted)]">Keep sensitive items behind their own passphrase.</span>
            </span>
            <ChevronRight size={17} className="shrink-0 text-[var(--muted-2)]" aria-hidden="true" />
          </button>
          <div className="flex items-center justify-between gap-3 p-4">
            <div className="min-w-0">
              <p className="text-sm font-medium">Lock now</p>
              <p className="mt-1 text-xs text-[var(--muted)]">Clears in-memory vault keys. Nothing is deleted.</p>
            </div>
            <button
              type="button"
              onClick={() => void logout()}
              className="min-h-11 shrink-0 rounded-xl border border-[var(--border)] px-4 text-sm font-medium hover:bg-[var(--hover)]"
            >
              Lock
            </button>
          </div>
        </div>
        {biometricError && (
          <p role="alert" className="text-sm text-[var(--danger)]">
            {biometricError}
          </p>
        )}
      </section>

      <section aria-labelledby="storage-heading" className="space-y-3">
        <SectionHeading id="storage-heading" title="Storage" />
        <StorageSection onNavigate={onNavigate} />
      </section>

      <section aria-labelledby="data-heading" className="space-y-3">
        <SectionHeading id="data-heading" title="Your data" />
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-sm font-medium">{itemCount} items stored on this device</p>
          <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
            OG has no account and no cloud. Nothing is uploaded automatically.
          </p>
          <button
            type="button"
            onClick={exportLibrary}
            className="mt-3 min-h-11 rounded-xl border border-[var(--border)] px-4 text-sm font-medium hover:bg-[var(--hover)]"
          >
            Export library
          </button>
        </div>
      </section>

      <section aria-labelledby="lookup-heading" className="space-y-3">
        <SectionHeading id="lookup-heading" title="Online lookup" />
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-sm font-medium">
                <Globe2 size={15} aria-hidden="true" className="text-[var(--muted)]" /> Find cover art and lyrics online
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
                Off until you turn it on. When enabled, OG asks iTunes, Deezer, LRCLIB and lyrics.ovh for covers or lyrics you search for.
                Saved artwork and lyrics still open when it is off.
              </p>
            </div>
            <Switch
              checked={onlineLookup}
              label="Find cover art and lyrics online"
              onChange={(enabled) => void setOnlineLookup(enabled).catch(() => undefined)}
            />
          </div>
          {lookupSaving && <p className="mt-2 text-xs text-[var(--muted)]">Saving…</p>}
          {lookupError && <p role="alert" className="mt-2 text-xs text-[var(--danger)]">{lookupError}</p>}
          {!onlineLookup && (
            <p className="mt-2 rounded-lg bg-[var(--surface-2)] px-3 py-2 text-xs text-[var(--muted)]">
              Offline: searches are unavailable, and automatic lyric lookup is skipped when a track starts.
            </p>
          )}
        </div>
      </section>

      <WhatsNewSection />

      <AboutSection />

      <OtherProductsSection />

      <details className="group rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
        <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 text-sm font-medium">
          <span>
            Device audit
            {needsAttention.length > 0 && (
              <span className="ml-2 rounded-full bg-[var(--warning-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--warning)]">
                {needsAttention.length}
              </span>
            )}
          </span>
          <ChevronRight
            size={17}
            aria-hidden="true"
            className="shrink-0 text-[var(--muted-2)] transition-transform group-open:rotate-90"
          />
        </summary>
        <div className="space-y-5 border-t border-[var(--border)] px-4 py-4">
          <div>
            <p className="text-sm font-medium">Exposure warnings</p>
            <p className="mt-1 text-xs text-[var(--muted)]">What OG can honestly observe about this device.</p>
            {auditError && <p className="mt-2 text-xs text-[var(--danger)]">{auditError}</p>}
            {!warnings && !auditError && <p className="mt-3 text-xs text-[var(--muted)]">Scanning…</p>}
            {exposureEntries.length > 0 && (
              <ul className="mt-3 space-y-2">
                {exposureEntries.map((entry) => (
                  <li
                    key={entry.text}
                    className={`rounded-lg px-3 py-2 text-xs ${
                      entry.level === 'caution'
                        ? 'bg-[var(--danger-soft)] text-[var(--danger)]'
                        : 'bg-[var(--surface-2)] text-[var(--muted)]'
                    }`}
                  >
                    {entry.text}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <p className="text-sm font-medium">Permissions</p>
            <p className="mt-1 text-xs text-[var(--muted)]">Every Android permission this app declares, and why.</p>
            {permissions.length === 0 && !auditError && <p className="mt-3 text-xs text-[var(--muted)]">Reading permissions…</p>}
            {permissions.length > 0 && (
              <ul className="mt-3 divide-y divide-[var(--border)]">
                {permissions.map((name) => {
                  const info = describePermission(name);
                  return (
                    <li key={name} className="py-2">
                      <p className="text-xs font-medium">{info.label}</p>
                      <p className="mt-0.5 text-[11px] text-[var(--muted)]">{info.reason}</p>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          <div>
            <p className="text-sm font-medium">Network</p>
            <p className="mt-1 text-xs text-[var(--muted)]">What could ever leave this device, and why.</p>
            <ul className="mt-3 space-y-2">
              {NETWORK_PATHS.map((entry) => (
                <li key={entry.text} className="rounded-lg bg-[var(--surface-2)] px-3 py-2 text-xs text-[var(--muted)]">
                  {entry.text}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </details>
    </div>
  );
}
