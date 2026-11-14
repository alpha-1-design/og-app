import { useState } from 'react';
import { Fingerprint, Lock } from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';

export function LockScreen() {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const hasCredentials = useAuthStore((s) => s.hasCredentials);
  const setCredentials = useAuthStore((s) => s.setCredentials);
  const unlockWithPassword = useAuthStore((s) => s.unlockWithPassword);
  const unlockWithBiometrics = useAuthStore((s) => s.unlockWithBiometrics);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (hasCredentials) {
      if (!(await unlockWithPassword(password))) setError('Wrong password');
      return;
    }
    try {
      await setCredentials(password);
    } catch (cause) {
      setError((cause as Error).message);
    }
  };

  return (
    <div className="flex h-full flex-col items-center justify-center gap-6 px-8 text-center">
      <Lock size={28} className="text-[var(--accent)]" />
      <form onSubmit={submit} className="flex w-full max-w-xs flex-col gap-3">
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={hasCredentials ? 'Password' : 'Create a password'}
          className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-4 py-2.5 text-sm outline-none focus:border-[var(--accent)]"
        />
        <button type="submit" className="rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-white">
          {hasCredentials ? 'Unlock' : 'Set password'}
        </button>
        {error && <p className="text-xs text-[var(--danger)]">{error}</p>}
      </form>
      {hasCredentials && (
        <button
          onClick={() => unlockWithBiometrics()}
          className="flex items-center gap-2 rounded-xl border border-[var(--border)] px-4 py-2.5 text-sm text-[var(--muted)]"
        >
          <Fingerprint size={16} />
          Use biometrics
        </button>
      )}
    </div>
  );
}
