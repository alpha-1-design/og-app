import { useEffect, useState } from 'react';
import { ExternalLink, FileText, Github, Mail, RefreshCw, ShieldCheck } from 'lucide-react';
import {
  APP_NAME,
  APP_VERSION,
  FDROID_URL,
  REPO_URL,
  RELEASES_URL,
} from '../../config/appInfo';
import { getPlatform } from '../../platform/runtime';
import { readCrashes } from '../../services/crashCapture';
import { reportRecipient, sendIssueReport } from '../../services/diagnostics';
import { LegalPage, type LegalDocumentId } from './LegalPage';
import {
  checkForUpdate,
  getUpdateContext,
  updateAdvice,
  updateDestination,
  type UpdateChannel,
  type UpdateCheckResult,
} from '../../services/updater';

const CHANNEL_LABEL: Record<UpdateChannel, string> = {
  web: 'Web build',
  fdroid: 'F-Droid build',
  github: 'Direct install',
  android: 'Store build',
};

function Heading({ id, children }: { id: string; children: string }) {
  return (
    <h2 id={id} className="text-[13px] font-semibold uppercase tracking-[0.14em] text-[var(--muted-2)]">
      {children}
    </h2>
  );
}

export function AboutSection() {
  const [channel, setChannel] = useState<UpdateChannel>(() =>
    getPlatform().kind === 'capacitor' ? 'android' : 'web',
  );
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<UpdateCheckResult | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportNote, setReportNote] = useState('');
  const [sendingReport, setSendingReport] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [reportSent, setReportSent] = useState(false);
  const [legal, setLegal] = useState<LegalDocumentId | null>(null);

  // Counted when the panel opens so the number reflects this visit's captures.
  const [crashCount, setCrashCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void getUpdateContext()
      .then((context) => {
        if (!cancelled) setChannel(context.channel);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const check = async () => {
    setChecking(true);
    setError(null);
    try {
      setResult(await checkForUpdate());
    } catch (cause) {
      setResult(null);
      setError(cause instanceof Error ? cause.message : 'The update check could not complete.');
    } finally {
      setChecking(false);
    }
  };

  const toggleReport = () => {
    setReportError(null);
    setReportSent(false);
    if (!reportOpen) setCrashCount(readCrashes().length);
    setReportOpen((open) => !open);
  };

  const sendReport = async () => {
    setSendingReport(true);
    setReportError(null);
    try {
      const { started } = await sendIssueReport(reportNote);
      if (started) {
        setReportSent(true);
        setReportOpen(false);
        setReportNote('');
      } else {
        setReportError('No email app could be opened. Nothing was sent — try again or email the report manually.');
      }
    } catch (cause) {
      setReportError(cause instanceof Error ? cause.message : 'The report could not be created.');
    } finally {
      setSendingReport(false);
    }
  };

  const currentVersion = result?.currentVersion || APP_VERSION;
  const destination = result ? updateDestination(result) : RELEASES_URL;
  const actionLabel =
    channel === 'fdroid'
      ? 'Open in F-Droid'
      : channel === 'web'
        ? 'View release notes'
        : 'View signed release';

  return (
    <>
      <section aria-labelledby="about-heading" className="space-y-3">
        <Heading id="about-heading">About</Heading>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-base font-semibold">{APP_NAME}</p>
              <p className="mt-0.5 text-xs text-[var(--muted)]">
                Version {currentVersion} · {CHANNEL_LABEL[channel]}
              </p>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--surface-2)] px-2.5 py-1 text-[11px] font-medium text-[var(--muted)]">
              <ShieldCheck size={13} aria-hidden="true" /> Local-first
            </span>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-[var(--muted)]">
            Your notes, files and media stay on this device. OG has no account, no cloud and no telemetry.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border)] px-3.5 text-sm font-medium hover:bg-[var(--hover)]"
            >
              <Github size={15} aria-hidden="true" /> Source code
              <ExternalLink size={13} className="text-[var(--muted-2)]" aria-hidden="true" />
            </a>
            <a
              href={FDROID_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border)] px-3.5 text-sm font-medium hover:bg-[var(--hover)]"
            >
              F-Droid listing
              <ExternalLink size={13} className="text-[var(--muted-2)]" aria-hidden="true" />
            </a>
          </div>
        </div>
      </section>

      <section aria-labelledby="legal-heading" className="space-y-3">
        <Heading id="legal-heading">Legal</Heading>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <p className="text-sm font-medium">Terms of Service and Privacy Policy</p>
          <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
            The complete text that applies to this app, readable offline — no browser needed.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setLegal('terms')}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border)] px-3.5 text-sm font-medium hover:bg-[var(--hover)]"
            >
              <FileText size={15} aria-hidden="true" /> Terms of Service
            </button>
            <button
              type="button"
              onClick={() => setLegal('privacy')}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border)] px-3.5 text-sm font-medium hover:bg-[var(--hover)]"
            >
              <ShieldCheck size={15} aria-hidden="true" /> Privacy Policy
            </button>
          </div>
        </div>
      </section>

      <section aria-labelledby="updates-heading" data-update-channel={channel} className="space-y-3">
        <Heading id="updates-heading">Updates</Heading>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-medium">Check for a newer version</p>
              <p className="mt-1 text-xs text-[var(--muted)]">Installed: {currentVersion}</p>
            </div>
            <button
              type="button"
              onClick={() => void check()}
              disabled={checking}
              className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-[var(--border)] px-3.5 text-sm font-medium hover:bg-[var(--hover)] disabled:opacity-60"
            >
              <RefreshCw size={15} aria-hidden="true" className={checking ? 'animate-spin' : ''} />
              {checking ? 'Checking…' : 'Check for updates'}
            </button>
          </div>

          {error && (
            <p role="alert" className="mt-3 text-xs text-[var(--danger)]">
              {error}
            </p>
          )}

          {result && (
            <div role="status" className="mt-4 rounded-xl bg-[var(--surface-2)] p-3">
              <p className="text-sm font-medium">
                {result.updateAvailable && result.latest
                  ? `${result.latest.version} is available`
                  : `You’re up to date · ${currentVersion}`}
              </p>
              {result.latest && (
                <>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
                    {result.latest.notes.length > 220
                      ? `${result.latest.notes.slice(0, 220).trimEnd()}…`
                      : result.latest.notes}
                  </p>
                  <a
                    href={destination}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--border)] px-3 text-xs font-medium hover:bg-[var(--hover)]"
                  >
                    {actionLabel}
                    <ExternalLink size={13} aria-hidden="true" />
                  </a>
                </>
              )}
              <p className="mt-3 text-[11px] leading-relaxed text-[var(--muted-2)]">
                {updateAdvice(result)}
              </p>
            </div>
          )}

          {!result && (
            <p className="mt-3 text-[11px] leading-relaxed text-[var(--muted-2)]">
              {channel === 'fdroid'
                ? 'F-Droid signs its own builds. Updates open the F-Droid listing, never a GitHub APK.'
                : 'Nothing is sent until you tap. The check only reads the public release feed.'}
            </p>
          )}
        </div>
      </section>

      <section aria-labelledby="report-heading" className="space-y-3">
        <Heading id="report-heading">Report an issue</Heading>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-medium">Something broken or odd?</p>
              <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
                Email a diagnostic report to the developer ({reportRecipient()}). It contains your
                app version, device model, Android version and the last few captured errors —
                never your files, notes, titles or passphrase.
              </p>
              {crashCount > 0 && (
                <p className="mt-1 text-xs text-[var(--muted)]">
                  {crashCount} recent issue{crashCount === 1 ? '' : 's'} captured on this device.
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={toggleReport}
              className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-[var(--border)] px-3.5 text-sm font-medium hover:bg-[var(--hover)]"
            >
              <Mail size={15} aria-hidden="true" />
              {reportOpen ? 'Close' : 'Report'}
            </button>
          </div>

          {reportOpen && (
            <form
              className="mt-4 flex flex-col gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                void sendReport();
              }}
            >
              <textarea
                value={reportNote}
                onChange={(event) => setReportNote(event.target.value)}
                rows={3}
                placeholder="What happened? (optional)"
                aria-label="Describe the issue (optional)"
                className="w-full resize-y rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-4 py-3 text-sm outline-none focus:border-[var(--accent)]"
              />
              <button
                type="submit"
                disabled={sendingReport}
                className="inline-flex min-h-11 items-center gap-2 self-start rounded-xl bg-[var(--accent-ink)] px-4 text-sm font-semibold text-[var(--bg)] disabled:opacity-60"
              >
                <Mail size={15} aria-hidden="true" />
                {sendingReport ? 'Preparing…' : 'Create report & open email'}
              </button>
              {reportError && (
                <p role="alert" className="text-xs text-[var(--danger)]">
                  {reportError}
                </p>
              )}
            </form>
          )}

          {reportSent && !reportOpen && (
            <p role="status" className="mt-3 text-xs leading-relaxed text-[var(--muted)]">
              Report prepared — finish sending it from your email app. Captured
              errors were cleared from this device, so they will not repeat in
              the next report.
            </p>
          )}
        </div>
      </section>

      {legal && <LegalPage document={legal} onClose={() => setLegal(null)} />}
    </>
  );
}
