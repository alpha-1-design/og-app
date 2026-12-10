import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Fingerprint, FolderOpen, Lock, ShieldCheck, Sparkles, Library } from 'lucide-react';
import { useAuthStore } from '../../store/useAuthStore';
import { getPlatform } from '../../platform/runtime';
import { MIN_PASSPHRASE_LENGTH } from '../../services/auth/policy';
import { changeView } from '../../services/viewTransition';
import { GateBackdrop } from './GateBackdrop';
import { BrandMark } from '../BrandMark';

type Step = 'welcome' | 'access' | 'passphrase' | 'biometrics';

const HIGHLIGHTS = [
  { icon: Library, title: 'Everything in one place', body: 'Notes, files, music and movies indexed on this device.' },
  { icon: ShieldCheck, title: 'Private by default', body: 'No account, no telemetry. Online lookups are opt-in.' },
  { icon: Sparkles, title: 'Made to feel calm', body: 'A quiet, considered home for your library.' },
];

function passphraseIssue(passphrase: string, confirmation: string): string | null {
  if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
    return `Use at least ${MIN_PASSPHRASE_LENGTH} characters.`;
  }
  if (passphrase !== confirmation) return 'The two passphrases do not match.';
  return null;
}

export function Onboarding() {
  const completeSetup = useAuthStore((state) => state.completeSetup);
  const refreshBiometricAvailability = useAuthStore((state) => state.refreshBiometricAvailability);
  const biometricAvailable = useAuthStore((state) => state.biometricAvailable);
  const [step, setStep] = useState<Step>('welcome');
  const [passphrase, setPassphrase] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const nativeAccess = getPlatform().kind === 'capacitor';

  useEffect(() => {
    void refreshBiometricAvailability();
  }, [refreshBiometricAvailability]);

  const issue = useMemo(() => passphraseIssue(passphrase, confirmation), [passphrase, confirmation]);

  const finish = async (enableBiometrics: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const result = await completeSetup(passphrase, enableBiometrics);
      if (!result.ok) {
        // The library has not been created yet, so setup can stay on this step
        // until the fingerprint prompt completes or the user skips it.
        setError('Fingerprint unlock was not confirmed. Try again, or continue without it.');
        setBusy(false);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setBusy(false);
    }
  };

  const submitPassphrase = (event: React.FormEvent) => {
    event.preventDefault();
    if (issue) {
      setError(issue);
      return;
    }
    setError(null);
    if (biometricAvailable) changeView(() => setStep('biometrics'));
    else void finish(false);
  };

  const openAccess = async () => {
    try {
      await getPlatform().privacy.openPermissionSettings?.('app');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Android settings could not be opened.');
    }
  };

  const goBack = () => changeView(() => setStep('welcome'), 'back');

  return (
    <div className="relative isolate flex h-full flex-col overflow-y-auto bg-[var(--bg)] px-6 pb-[calc(var(--safe-area-bottom)+24px)] pt-[calc(var(--safe-area-top)+40px)] text-[var(--text)]">
      <GateBackdrop />
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
        <div className="flex items-center gap-3">
          <span className="og-glass-sheen block size-11 overflow-hidden rounded-[13px]">
            <BrandMark />
          </span>
          <span className="text-xs font-semibold uppercase tracking-[0.22em] text-[var(--muted)]">Private library</span>
        </div>

        {step === 'welcome' && (
          <div className="og-gate-name flex flex-1 flex-col motion-safe:animate-[og-rise-in_400ms_ease-out]">
            <h1 className="mt-10 text-[34px] font-semibold leading-[1.08] tracking-[-0.035em]">
              Your library.
              <br />
              Nobody else&rsquo;s.
            </h1>
            <p className="mt-4 text-sm leading-relaxed text-[var(--muted)]">
              OG keeps what matters on your phone: notes you write, files you keep, the music and films you already own.
            </p>

            <ul className="mt-8 space-y-4">
              {HIGHLIGHTS.map(({ icon: Icon, title, body }) => (
                <li key={title} className="flex gap-3">
                  <span className="og-glass-soft mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl border text-[var(--accent-ink)]">
                    <Icon size={17} aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{title}</span>
                    <span className="mt-0.5 block text-sm leading-relaxed text-[var(--muted)]">{body}</span>
                  </span>
                </li>
              ))}
            </ul>

            <div className="mt-auto pt-10">
              <button
                type="button"
                onClick={() => changeView(() => setStep(nativeAccess ? 'access' : 'passphrase'))}
                className="og-glass-btn flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl text-[15px] font-semibold text-[var(--bg)] transition-transform active:scale-[0.99]"
              >
                Get started <ArrowRight size={17} aria-hidden="true" />
              </button>
              <p className="mt-3 text-center text-xs text-[var(--muted-2)]">Takes less than a minute.</p>
            </div>
          </div>
        )}

        {step === 'access' && (
          <div className="og-gate-name flex flex-1 flex-col motion-safe:animate-[og-rise-in_300ms_ease-out]">
            <span className="og-glass-soft mt-10 grid size-12 place-items-center rounded-2xl border text-[var(--accent-ink)]">
              <FolderOpen size={21} aria-hidden="true" />
            </span>
            <h1 className="mt-5 text-[26px] font-semibold leading-tight tracking-[-0.03em]">Choose what OG can see</h1>
            <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
              Android will ask when OG first scans your device. The choice belongs to Android, and OG works with what you allow.
            </p>

            <ul className="mt-6 space-y-3 text-sm">
              <li className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
                <p className="font-medium">Allow all</p>
                <p className="mt-0.5 text-xs leading-relaxed text-[var(--muted)]">Finds music, films, photos, downloads and files on the SD card.</p>
              </li>
              <li className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
                <p className="font-medium">Allow limited</p>
                <p className="mt-0.5 text-xs leading-relaxed text-[var(--muted)]">Shows only the media you pick. OG can rescan those later.</p>
              </li>
              <li className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
                <p className="font-medium">Don&apos;t allow</p>
                <p className="mt-0.5 text-xs leading-relaxed text-[var(--muted)]">Notes still work. Files stay hidden until you change access in Android settings.</p>
              </li>
            </ul>

            <p className="mt-4 text-xs leading-relaxed text-[var(--muted-2)]">
              You can change this any time in Settings → Device access. OG never asks for your location or contacts.
            </p>
            {error && <p role="alert" className="mt-3 text-sm text-[var(--danger)]">{error}</p>}

            <div className="mt-auto pt-8">
              <button
                type="button"
                onClick={() => changeView(() => setStep('passphrase'))}
                className="og-glass-btn min-h-[52px] w-full rounded-2xl text-[15px] font-semibold text-[var(--bg)]"
              >
                Continue <ArrowRight size={17} aria-hidden="true" className="inline align-[-3px]" />
              </button>
              {typeof getPlatform().privacy.openPermissionSettings === 'function' && (
                <button type="button" onClick={() => void openAccess()} className="mt-2 min-h-11 w-full rounded-2xl text-sm font-medium text-[var(--muted)]">
                  Open Android settings
                </button>
              )}
              <button type="button" onClick={goBack} className="min-h-11 w-full rounded-2xl text-sm font-medium text-[var(--muted)]">
                Back
              </button>
            </div>
          </div>
        )}

        {step === 'passphrase' && (
          <form
            onSubmit={submitPassphrase}
            className="og-gate-name flex flex-1 flex-col motion-safe:animate-[og-rise-in_300ms_ease-out]"
          >
            <span className="og-glass-soft mt-10 grid size-12 place-items-center rounded-2xl border text-[var(--accent-ink)]">
              <Lock size={20} aria-hidden="true" />
            </span>
            <h1 className="mt-5 text-[26px] font-semibold leading-tight tracking-[-0.03em]">Create your passphrase</h1>
            <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
              It unlocks OG on this device and is never sent anywhere. There is no reset, so keep it somewhere safe.
            </p>

            <div className="mt-7 space-y-3">
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-[var(--muted)]">Passphrase</span>
                <input
                  type="password"
                  autoFocus
                  value={passphrase}
                  onChange={(event) => setPassphrase(event.target.value)}
                  autoComplete="new-password"
                  placeholder={`At least ${MIN_PASSPHRASE_LENGTH} characters`}
                  className="og-glass-soft min-h-[52px] w-full rounded-2xl border px-4 text-base outline-none transition-colors focus:border-[var(--accent-ink)] focus:bg-[var(--surface)]"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-[var(--muted)]">Confirm passphrase</span>
                <input
                  type="password"
                  value={confirmation}
                  onChange={(event) => setConfirmation(event.target.value)}
                  autoComplete="new-password"
                  placeholder="Type it again"
                  className="og-glass-soft min-h-[52px] w-full rounded-2xl border px-4 text-base outline-none transition-colors focus:border-[var(--accent-ink)] focus:bg-[var(--surface)]"
                />
              </label>
            </div>

            {error && <p role="alert" className="mt-3 text-sm text-[var(--danger)]">{error}</p>}

            <div className="mt-auto pt-10">
              <button
                type="submit"
                disabled={busy}
                className="og-glass-btn min-h-[52px] w-full rounded-2xl text-[15px] font-semibold text-[var(--bg)] disabled:opacity-60"
              >
                {busy ? 'Creating…' : 'Create library'}
              </button>
              <button
                type="button"
                onClick={goBack}
                className="mt-2 min-h-11 w-full rounded-2xl text-sm font-medium text-[var(--muted)]"
              >
                Back
              </button>
            </div>
          </form>
        )}

        {step === 'biometrics' && (
          <div className="og-gate-name flex flex-1 flex-col motion-safe:animate-[og-rise-in_300ms_ease-out]">
            <span className="og-glass-soft mt-10 grid size-12 place-items-center rounded-2xl border text-[var(--accent-ink)]">
              <Fingerprint size={22} aria-hidden="true" />
            </span>
            <h1 className="mt-5 text-[26px] font-semibold leading-tight tracking-[-0.03em]">Open OG with your fingerprint</h1>
            <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
              Unlock with the sensor you already use for this phone. Your passphrase still works, and the private vault
              always asks for its own.
            </p>

            {error && <p role="alert" className="mt-4 text-sm text-[var(--danger)]">{error}</p>}

            <div className="mt-auto pt-10">
              <button
                type="button"
                disabled={busy}
                onClick={() => void finish(true)}
            className="og-glass-btn flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl text-[15px] font-semibold text-[var(--bg)] disabled:opacity-60"
          >
            <Fingerprint size={17} aria-hidden="true" /> {busy ? 'Setting up…' : 'Enable fingerprint unlock'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void finish(false)}
                className="mt-2 min-h-11 w-full rounded-2xl text-sm font-medium text-[var(--muted)] disabled:opacity-60"
              >
                Not now
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
