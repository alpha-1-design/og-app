import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Fingerprint, Lock } from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';
import { useProfileStore } from '../store/useProfileStore';
import { WelcomeBack } from './WelcomeBack';

export function LockScreen() {
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const hasCredentials = useAuthStore((s) => s.hasCredentials);
  const setCredentials = useAuthStore((s) => s.setCredentials);
  const unlockWithPassword = useAuthStore((s) => s.unlockWithPassword);
  const unlockWithBiometrics = useAuthStore((s) => s.unlockWithBiometrics);
  const biometricEnabled = useAuthStore((s) => s.biometricEnabled);
  const biometricAvailable = useAuthStore((s) => s.biometricAvailable);
  const biometricChecked = useAuthStore((s) => s.biometricChecked);
  const refreshBiometricAvailability = useAuthStore((s) => s.refreshBiometricAvailability);
  const retryAfterMs = useAuthStore((s) => s.passphraseRetryAfterMs);
  const refreshUnlockThrottle = useAuthStore((s) => s.refreshUnlockThrottle);
  const displayName = useProfileStore((s) => s.profile.displayName);
  const loadProfile = useProfileStore((s) => s.load);
  const inputRef = useRef<HTMLInputElement>(null);
  const biometricAttempted = useRef(false);

  useEffect(() => {
    void refreshBiometricAvailability();
    refreshUnlockThrottle();
  }, [refreshBiometricAvailability, refreshUnlockThrottle]);

  // Tick the lockout countdown down to zero so the passphrase field re-enables.
  useEffect(() => {
    if (retryAfterMs <= 0) return;
    const timer = window.setInterval(() => refreshUnlockThrottle(), 1000);
    return () => window.clearInterval(timer);
  }, [retryAfterMs, refreshUnlockThrottle]);

  const throttled = retryAfterMs > 0;
  const retrySeconds = Math.ceil(retryAfterMs / 1000);

  // Best-effort: load the saved display name so the returning-user greeting can
  // address them. The greeting falls back to no name if this is unavailable.
  useEffect(() => {
    void loadProfile().catch(() => undefined);
  }, [loadProfile]);

  const tryBiometrics = async () => {
    setError('');
    setBusy(true);
    const unlocked = await unlockWithBiometrics();
    setBusy(false);
    if (!unlocked) setError('Biometric unlock did not complete. Use your passphrase.');
  };

  // Offer the sensor as soon as the lock screen appears, once per visit.
  useEffect(() => {
    if (!hasCredentials || !biometricEnabled || !biometricAvailable || biometricAttempted.current) return;
    biometricAttempted.current = true;
    void tryBiometrics();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [biometricEnabled, biometricAvailable, hasCredentials]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (hasCredentials) {
        const unlocked = await unlockWithPassword(password);
        if (!unlocked) {
          setError('That passphrase is not right.');
          setPassword('');
          inputRef.current?.focus();
        }
      } else {
        await setCredentials(password);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-full flex-col justify-center bg-[var(--bg)] px-6 pb-[calc(var(--safe-area-bottom)+24px)] pt-[calc(var(--safe-area-top)+24px)] text-[var(--text)]">
      <div className="mx-auto w-full max-w-xs motion-safe:animate-[og-rise-in_350ms_ease-out]">
        <span className="mx-auto grid size-14 place-items-center rounded-[18px] bg-[var(--accent)] text-[18px] font-bold tracking-[-0.05em] text-[#f4f1e8] shadow-lg">
          OG
        </span>
        <h1 className="mt-6 text-center text-xl font-semibold tracking-[-0.02em]">
          {hasCredentials ? 'Welcome back' : 'Create your passphrase'}
        </h1>
        <p className="mt-2 text-center text-sm leading-relaxed text-[var(--muted)]">
          {hasCredentials ? 'Your library is locked on this device.' : 'This passphrase opens OG. It never leaves your phone.'}
        </p>

        {/* Returning users (credentials already exist from a prior launch) get a
            brief greeting. The very first run shows onboarding, so never reaches
            this screen with an unlaunched flag. */}
        {hasCredentials && <WelcomeBack displayName={displayName} />}

        {/* TODO(throttle): Another agent is adding a persisted unlock-throttle API
            in useAuthStore/authService. When it lands, show the remaining lockout
            countdown / "try again in …" message here. Do not invent an API name
            or wire a guessed function before that API exists. */}

        <form onSubmit={submit} className="mt-8 space-y-3">
          <div className="relative">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--muted-2)]">
              <Lock size={16} aria-hidden="true" />
            </span>
            <input
              ref={inputRef}
              type={visible ? 'text' : 'password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder={hasCredentials ? 'Passphrase' : 'At least 8 characters'}
              autoComplete={hasCredentials ? 'current-password' : 'new-password'}
              disabled={throttled}
              className="min-h-[52px] w-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] pl-11 pr-12 text-base outline-none transition-colors focus:border-[var(--accent-ink)]"
            />
            <button
              type="button"
              onClick={() => setVisible((value) => !value)}
              aria-label={visible ? 'Hide passphrase' : 'Show passphrase'}
              className="absolute right-1 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-xl text-[var(--muted)]"
            >
              {visible ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>

          <button
            type="submit"
            disabled={busy || throttled || password.length === 0}
            className="min-h-[52px] w-full rounded-2xl bg-[var(--accent-ink)] text-[15px] font-semibold text-[var(--bg)] transition-transform active:scale-[0.99] disabled:opacity-50"
          >
            {busy ? 'Opening…' : throttled ? `Try again in ${retrySeconds}s` : hasCredentials ? 'Unlock' : 'Set passphrase'}
          </button>
        </form>

        {throttled && (
          <p role="status" className="mt-3 text-center text-sm text-[var(--warning, var(--muted))]">
            Too many attempts. Try again in {retrySeconds} seconds.
          </p>
        )}

        {error && !throttled && (
          <p role="alert" className="mt-3 text-center text-sm text-[var(--danger)]">
            {error}
          </p>
        )}

        {hasCredentials && biometricChecked && biometricAvailable && biometricEnabled && (
          <button
            type="button"
            onClick={() => void tryBiometrics()}
            disabled={busy}
            className="mt-5 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl border border-[var(--border)] text-sm font-medium text-[var(--text-2)] transition-colors hover:bg-[var(--hover)] disabled:opacity-60"
          >
            <Fingerprint size={17} aria-hidden="true" />
            Unlock with biometrics
          </button>
        )}

      </div>
    </div>
  );
}
