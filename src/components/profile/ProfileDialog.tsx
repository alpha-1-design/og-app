import { useEffect, useState, type FormEvent } from 'react';
import { LogOut, Settings, X } from 'lucide-react';
import { PROFILE_AVATARS, type ProfileAvatarId } from '../../types/Profile';
import type { LocalProfile } from '../../types/Profile';
import { ProfileAvatar } from './ProfileAvatar';
import { Sheet } from '../ui/Sheet';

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
    <Sheet labelledBy="profile-title" onClose={onClose} size="compact">
      <div className="p-5 sm:p-6">
        <header className="mb-5 flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <ProfileAvatar avatarId={avatarId} size="lg" />
            <div className="min-w-0">
              <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-[var(--muted-2)]">This device</p>
              <h2 id="profile-title" className="text-lg font-semibold leading-tight">
                {profile.displayName || 'Your profile'}
              </h2>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={onOpenSettings}
              className="flex min-h-10 items-center gap-1.5 rounded-xl px-2.5 text-sm font-medium text-[var(--muted)] hover:bg-[var(--hover)]"
            >
              <Settings size={16} aria-hidden="true" /> Settings
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close profile"
              className="flex size-10 items-center justify-center rounded-xl text-[var(--muted)] hover:bg-[var(--hover)]"
            >
              <X size={18} aria-hidden="true" />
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
                  className={`flex min-h-20 flex-col items-center justify-center gap-1 rounded-xl border text-xs transition-colors ${
                    avatarId === avatar.id
                      ? 'border-[var(--accent-ink)] bg-[var(--accent-soft)]'
                      : 'border-transparent hover:bg-[var(--hover)]'
                  }`}
                >
                  <ProfileAvatar avatarId={avatar.id} size="sm" />
                  <span>{avatar.label}</span>
                </button>
              ))}
            </div>
          </fieldset>

          {(error || saveError) && (
            <p role="alert" className="text-sm text-[var(--danger)]">
              {saveError ?? error}
            </p>
          )}

          <div className="flex gap-3">
            <button
              type="submit"
              disabled={saving}
              className="min-h-12 flex-1 rounded-xl bg-[var(--accent-ink)] px-4 text-sm font-semibold text-[var(--bg)] disabled:opacity-60"
            >
              {saving ? 'Saving…' : 'Save profile'}
            </button>
            <button
              type="button"
              onClick={onLogout}
              aria-label="Log out"
              className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[var(--border)] px-4 text-sm font-medium text-[var(--muted)] hover:bg-[var(--hover)]"
            >
              <LogOut size={16} aria-hidden="true" /> Lock
            </button>
          </div>
        </form>
      </div>
    </Sheet>
  );
}
