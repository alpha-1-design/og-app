import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Check, Inbox, LoaderCircle, Radar, Send, ShieldCheck, Smartphone, TriangleAlert, X } from 'lucide-react';
import { Sheet } from '../../components/ui/Sheet';
import { useNearbyStore, nearbyFilesFrom } from '../../store/useNearbyStore';
import { useProfileStore } from '../../store/useProfileStore';
import { isNearbySupported } from '../../platform/capacitor/nearbyTransfer';
import {
  describeOffer,
  discoveryPhase,
  formatBytes,
  formatSpeed,
  progressFraction,
  progressPercent,
} from '../../services/nearby/protocol';

/** Ring that fills with real transferred bytes, never with elapsed time. */
function ProgressRing({ fraction, children }: { fraction: number; children: ReactNode }) {
  const radius = 30;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(1, Math.max(0, fraction));
  return (
    <div className="relative grid size-20 place-items-center">
      <svg viewBox="0 0 72 72" className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle cx="36" cy="36" r={radius} fill="none" stroke="var(--border)" strokeWidth="6" />
        <circle
          cx="36"
          cy="36"
          r={radius}
          fill="none"
          stroke="var(--accent-ink)"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - clamped)}
          className="transition-[stroke-dashoffset] duration-300 motion-reduce:transition-none"
        />
      </svg>
      {children}
    </div>
  );
}

/** One tappable phone in the send list. */
function PeerRow({
  name,
  onSend,
  disabled,
  busy,
}: {
  name: string;
  onSend: () => void;
  disabled: boolean;
  busy: boolean;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onSend}
        disabled={disabled || busy}
        className="flex min-h-14 w-full items-center gap-3 rounded-2xl border border-[var(--border)] px-3 text-left transition-colors hover:bg-[var(--hover)] disabled:opacity-50"
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--accent-files-soft)] text-[var(--accent-ink)]">
          <Smartphone size={18} aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{name}</span>
        <Send size={16} className="shrink-0 text-[var(--muted)]" aria-hidden="true" />
      </button>
    </li>
  );
}

export function NearbyPanel() {
  const open = useNearbyStore((state) => state.open);
  const mode = useNearbyStore((state) => state.mode);
  const phase = useNearbyStore((state) => state.phase);
  const files = useNearbyStore((state) => state.files);
  const peers = useNearbyStore((state) => state.peers);
  const code = useNearbyStore((state) => state.code);
  const typedCode = useNearbyStore((state) => state.typedCode);
  const displayName = useNearbyStore((state) => state.displayName);
  const incoming = useNearbyStore((state) => state.incoming);
  const progress = useNearbyStore((state) => state.progress);
  const folder = useNearbyStore((state) => state.folder);
  const message = useNearbyStore((state) => state.message);
  const error = useNearbyStore((state) => state.error);
  const busy = useNearbyStore((state) => state.busy);
  const close = useNearbyStore((state) => state.close);
  const setMode = useNearbyStore((state) => state.setMode);
  const setTypedCode = useNearbyStore((state) => state.setTypedCode);
  const setDisplayName = useNearbyStore((state) => state.setDisplayName);
  const sendTo = useNearbyStore((state) => state.sendTo);
  const accept = useNearbyStore((state) => state.accept);
  const decline = useNearbyStore((state) => state.decline);
  const cancel = useNearbyStore((state) => state.cancel);
  const startSearching = useNearbyStore((state) => state.startSearching);
  const profileName = useProfileStore((state) => state.profile.displayName);

  useEffect(() => {
    if (open) setDisplayName(profileName);
  }, [open, profileName, setDisplayName]);

  const sendable = useMemo(() => nearbyFilesFrom(files), [files]);
  const totalBytes = useMemo(() => sendable.reduce((sum, file) => sum + Math.max(0, file.size), 0), [sendable]);
  // Discovery has to be honest about time: after the timeout the UI offers the
  // code instead of spinning for ever on a network that blocks phone-to-phone
  // traffic.
  const [searchElapsedMs, setSearchElapsedMs] = useState(0);
  const searching = open && mode === 'send' && phase === 'searching' && peers.length === 0;
  useEffect(() => {
    if (!searching) {
      setSearchElapsedMs(0);
      return undefined;
    }
    const started = Date.now();
    const timer = window.setInterval(() => setSearchElapsedMs(Date.now() - started), 500);
    return () => window.clearInterval(timer);
  }, [searching]);
  const discovery = discoveryPhase(peers.length, searchElapsedMs);
  const fraction = progress ? progressFraction(progress.sentBytes, progress.totalBytes) : 0;
  const supported = isNearbySupported();

  if (!open) return null;

  const transferring = phase === 'transferring';
  const done = phase === 'done';

  return (
    <Sheet labelledBy="nearby-title" onClose={() => void close()} size="full">
      <div className="px-4 pb-6 pt-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="nearby-title" className="text-xl font-semibold tracking-[-0.02em]">Nearby</h2>
            <p className="mt-1 truncate text-sm text-[var(--muted)]">
              {displayName} · this network only
            </p>
          </div>
          <button
            type="button"
            onClick={() => void close()}
            aria-label="Close nearby"
            className="grid size-11 shrink-0 place-items-center rounded-full text-[var(--muted)] hover:bg-[var(--hover)]"
          >
            <X size={19} aria-hidden="true" />
          </button>
        </div>

        {!supported ? (
          <div className="mt-5 flex gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
            <TriangleAlert size={19} className="mt-0.5 shrink-0 text-[var(--danger)]" aria-hidden="true" />
            <div>
              <p className="font-medium">Android only</p>
              <p className="mt-1 text-sm leading-relaxed text-[var(--muted)]">
                Nearby needs the OG Android app. The browser build cannot reach another phone.
              </p>
            </div>
          </div>
        ) : (
          <>
            <div role="group" aria-label="Nearby mode" className="mt-4 flex gap-1 rounded-full border border-[var(--border)] p-1">
              <button
                type="button"
                aria-pressed={mode === 'send'}
                onClick={() => void setMode('send')}
                disabled={transferring}
                className={`min-h-10 flex-1 rounded-full text-sm font-medium transition-colors disabled:opacity-40 ${
                  mode === 'send' ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)]' : 'text-[var(--muted)]'
                }`}
              >
                Send
              </button>
              <button
                type="button"
                aria-pressed={mode === 'receive'}
                onClick={() => void setMode('receive')}
                disabled={transferring}
                className={`min-h-10 flex-1 rounded-full text-sm font-medium transition-colors disabled:opacity-40 ${
                  mode === 'receive' ? 'bg-[var(--accent-soft)] text-[var(--accent-ink)]' : 'text-[var(--muted)]'
                }`}
              >
                Receive
              </button>
            </div>

            {error && (
              <p role="alert" className="mt-4 rounded-xl border border-[var(--danger)] px-3 py-2 text-sm text-[var(--danger)]">
                {error}
              </p>
            )}
            {message && !error && (
              <p role="status" className="mt-4 rounded-xl bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--muted)]">
                {message}
              </p>
            )}

            {mode === 'send' ? (
              <div className="mt-5">
                <div className="flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--surface)] text-[var(--accent-ink)]">
                    <Inbox size={18} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {sendable.length === 0
                        ? 'No files chosen'
                        : sendable.length === 1
                          ? sendable[0].name
                          : `${sendable.length} files`}
                    </p>
                    <p className="text-xs text-[var(--muted)]">
                      {sendable.length === 0 ? 'Pick files in Files, then tap Share nearby.' : formatBytes(totalBytes)}
                    </p>
                  </div>
                </div>

                <label className="mt-4 block text-sm font-medium" htmlFor="nearby-code">
                  Code on the other phone
                </label>
                <input
                  id="nearby-code"
                  value={typedCode}
                  onChange={(event) => setTypedCode(event.target.value)}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  placeholder="000000"
                  className="mt-1 h-14 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-center font-mono text-2xl tracking-[0.4em] outline-none focus-visible:border-[var(--accent-ink)]"
                />

                <div className="mt-5 flex items-center justify-between gap-2">
                  <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--muted)]">
                    Phones on this Wi-Fi
                  </p>
                  <button
                    type="button"
                    onClick={() => void startSearching()}
                    disabled={transferring || busy}
                    className="min-h-9 rounded-full border border-[var(--border)] px-3 text-xs text-[var(--muted)] disabled:opacity-40"
                  >
                    Search again
                  </button>
                </div>

                {phase === 'searching' && (
                  <p className="mt-3 flex items-center gap-2 text-sm text-[var(--muted)]">
                    <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> Looking for OG…
                  </p>
                )}

                {discovery === 'isolated' && (
                  <div className="mt-3 rounded-2xl border border-[var(--border)] p-3 text-sm leading-relaxed text-[var(--muted)]">
                    No phone answered. Some Wi-Fi networks block phone-to-phone traffic. Use a hotspot
                    on one phone, or put both phones on the same ordinary network.
                  </div>
                )}

                {peers.length > 0 && (
                  <ul className="mt-3 grid gap-2">
                    {peers.map((peer) => (
                      <PeerRow
                        key={peer.id}
                        name={peer.name}
                        disabled={typedCode.length !== 6 || sendable.length === 0}
                        busy={busy || transferring}
                        onSend={() => void sendTo(peer)}
                      />
                    ))}
                  </ul>
                )}

                {transferring && !progress && (
                  <p className="mt-4 text-sm text-[var(--muted)]">Waiting for the other phone to accept…</p>
                )}
              </div>
            ) : (
              <div className="mt-5">
                <div className="flex flex-col items-center rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-5 text-center">
                  <span className="relative grid size-16 place-items-center rounded-full bg-[var(--surface)]">
                    {!done && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-0 rounded-full border border-[var(--accent-ink)] opacity-40 motion-safe:animate-ping"
                      />
                    )}
                    <Radar size={24} className="text-[var(--accent-ink)]" aria-hidden="true" />
                  </span>
                  <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--muted)]">
                    Your code
                  </p>
                  <p className="mt-1 font-mono text-4xl tracking-[0.3em]" aria-live="polite">
                    {code || '------'}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--muted)]">
                    Keep this screen open. Other phones only see OG while it is up.
                  </p>
                </div>

                {incoming && (
                  <div className="mt-4 rounded-2xl border border-[var(--border)] p-4">
                    <p className="text-sm font-semibold">{incoming.senderName} wants to send</p>
                    <p className="mt-1 text-sm text-[var(--muted)]">
                      {describeOffer({
                        senderName: incoming.senderName,
                        files: incoming.files,
                        totalBytes: incoming.totalBytes,
                      })}
                    </p>
                    <ul className="mt-2 max-h-32 overflow-y-auto text-xs text-[var(--muted)]">
                      {incoming.files.map((file, index) => (
                        <li key={`${file.name}-${index}`} className="truncate">
                          {file.name} · {formatBytes(file.size)}
                        </li>
                      ))}
                    </ul>
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        onClick={() => void accept()}
                        disabled={busy}
                        className="min-h-12 flex-1 rounded-xl bg-[var(--accent-ink)] text-sm font-semibold text-[var(--bg)] disabled:opacity-50"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => void decline()}
                        disabled={busy}
                        className="min-h-12 flex-1 rounded-xl border border-[var(--border)] text-sm font-medium disabled:opacity-50"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {progress && (
              <div className="mt-5 flex items-center gap-4 rounded-2xl border border-[var(--border)] p-4">
                <ProgressRing fraction={fraction}>
                  <span className="text-sm font-semibold">{progressPercent(progress.sentBytes, progress.totalBytes)}%</span>
                </ProgressRing>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {progress.fileName || 'Transferring'}
                  </p>
                  <p className="text-xs text-[var(--muted)]">
                    {formatBytes(progress.sentBytes)} of {formatBytes(progress.totalBytes)}
                    {progress.totalFiles > 1 ? ` · file ${Math.min(progress.filesDone + 1, progress.totalFiles)} of ${progress.totalFiles}` : ''}
                  </p>
                  <p className="text-xs text-[var(--muted)]">{formatSpeed(progress.sentBytes, 1000)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void cancel()}
                  className="min-h-10 shrink-0 rounded-full border border-[var(--border)] px-3 text-xs text-[var(--muted)]"
                >
                  Cancel
                </button>
              </div>
            )}

            {done && (
              <div className="mt-5 flex items-start gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-4">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-ink)]">
                  <Check size={18} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="font-medium">Arrived</p>
                  <p className="mt-1 break-words text-xs leading-relaxed text-[var(--muted)]">
                    {folder ? `Saved to ${folder}.` : 'Saved to Downloads/OG/Nearby.'} They are in Files now.
                  </p>
                </div>
              </div>
            )}

            <p className="mt-5 flex items-start gap-2 text-xs leading-relaxed text-[var(--muted)]">
              <ShieldCheck size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
              Files go phone to phone on this network. Nothing passes through a server, and the other
              phone must accept before a byte is sent.
            </p>
          </>
        )}
      </div>
    </Sheet>
  );
}
