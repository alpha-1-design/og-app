import { useEffect, useState, type FormEvent } from 'react';
import { LogOut, Settings, X } from 'lucide-react';
import { PROFILE_AVATARS, type ProfileAvatarId } from '../../types/Profile';
import type { LocalProfile } from '../../types/Profile';
import { ProfileAvatar } from './ProfileAvatar';

interface ProfileDialogProps {
  profile: LocalProfile;
  saving: boolean;
  error: string | null;
  onSave: (displayName: string, avatarId: ProfileAvatarId) => Promise<void>;
  onLogout: () => void;
  onOpenSettings: () => void;
  onClose: () => void;
}

export function ProfileDialog({ profile, saving, error, onSave, onLogout, onOpenSettings, onClose }: ProfileDialogProps) {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [avatarId, setAvatarId] = useState(profile.avatarId);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(profile.displayName);
    setAvatarId(profile.avatarId);
  }, [profile]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaveError(null);
    try {
      await onSave(displayName, avatarId);
      onClose();
    } catch (saveFailure) {
      setSaveError(saveFailure instanceof Error ? saveFailure.message : String(saveFailure));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--scrim)] sm:items-center sm:p-6">
      <section role="dialog" aria-modal="true" aria-labelledby="profile-title" className="w-full max-w-md rounded-t-2xl border border-[var(--border)] bg-[var(--surface)] p-5 pb-[var(--safe-area-bottom)] text-[var(--text)] shadow-2xl sm:rounded-2xl sm:p-6">
        <header className="mb-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <ProfileAvatar avatarId={avatarId} size="lg" />
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-[var(--muted)]">This device</p>
              <h2 id="profile-title" className="text-lg font-semibold">Your profile</h2>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button type="button" onClick={onOpenSettings} className="flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm text-[var(--muted)] hover:bg-[var(--hover)]">
              <Settings size={16} aria-hidden="true" /> Settings
            </button>
            <button type="button" onClick={onClose} aria-label="Close profile" className="flex size-11 items-center justify-center rounded-xl text-[var(--muted)] hover:bg-[var(--hover)]">
              <X size={18} />
            </button>
          </div>
        </header>

        <form onSubmit={(event) => void submit(event)} className="space-y-5">
          <label className="block space-y-2 text-sm font-medium">
            <span>Display name</span>
            <input
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              maxLength={40}
              placeholder="What should we call you?"
              className="min-h-12 w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-base outline-none focus-visible:border-[var(--accent-ink)]"
            />
          </label>

          <fieldset>
            <legend className="mb-3 text-sm font-medium">Choose an avatar</legend>
            <div className="grid grid-cols-4 gap-2">
              {PROFILE_AVATARS.map((avatar) => (
                <button
                  key={avatar.id}
                  type="button"
                  aria-label={`Choose ${avatar.label} avatar`}
                  aria-pressed={avatarId === avatar.id}
                  onClick={() => setAvatarId(avatar.id)}
                  className={`flex min-h-20 flex-col items-center justify-center gap-1 rounded-xl border text-xs transition-colors ${avatarId === avatar.id ? 'border-[var(--accent-ink)] bg-[var(--accent-soft)]' : 'border-transparent hover:bg-[var(--hover)]'}`}
                >
                  <ProfileAvatar avatarId={avatar.id} size="sm" />
                  <span>{avatar.label}</span>
                </button>
              ))}
            </div>
          </fieldset>

          {(error || saveError) && <p role="alert" className="text-sm text-[var(--danger)]">{saveError ?? error}</p>}

          <div className="flex gap-3">
            <button type="submit" disabled={saving} className="min-h-12 flex-1 rounded-xl bg-[var(--accent-ink)] px-4 text-sm font-semibold text-[var(--bg)] disabled:opacity-60">
              {saving ? 'Saving…' : 'Save profile'}
            </button>
            <button type="button" onClick={onLogout} aria-label="Log out" className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[var(--border)] px-4 text-sm font-medium text-[var(--muted)] hover:bg-[var(--hover)]">
              <LogOut size={16} aria-hidden="true" /> Log out
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
