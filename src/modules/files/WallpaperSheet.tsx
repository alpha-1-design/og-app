import { useState, type ReactNode } from 'react';
import { ImagePlay, LoaderCircle, Lock, Smartphone, Wallpaper, X } from 'lucide-react';
import type { OgItem } from '../../types/OgItem';
import { deviceScanner } from '../../platform/capacitor/deviceScanner';
import { getPlatform } from '../../platform/runtime';
import { useBackClose } from '../../services/backNavigation';

type WallpaperTarget = 'home' | 'lock' | 'both';

interface WallpaperSheetProps {
  /** The photo the user picked; it leads the live-wallpaper slideshow. */
  photo: OgItem;
  /** Every photo available for a slideshow, in display order. */
  photos?: OgItem[];
  onClose(): void;
}

/**
 * Android owns the final confirmation, so this sheet only starts the trip:
 * a static wallpaper is written straight to WallpaperManager, while a live
 * wallpaper opens the system preview for the OG slideshow service.
 */
export function WallpaperSheet({ photo, photos = [], onClose }: WallpaperSheetProps) {
  // Back must dismiss this sheet, not the viewer sitting underneath it.
  useBackClose(onClose, true);
  const [busy, setBusy] = useState<'home' | 'lock' | 'both' | 'live' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const uri = photo.sourcePath;
  const slideshow = [photo, ...photos.filter((entry) => entry.id !== photo.id && entry.sourcePath)]
    .filter((entry) => Boolean(entry.sourcePath))
    .slice(0, 24);

  const apply = (target: WallpaperTarget, done: string) => {
    if (!uri) {
      setError('This photo has no readable device location.');
      return;
    }
    setBusy(target);
    setError(null);
    setMessage(null);
    void deviceScanner
      .setWallpaper(uri, target)
      .then(() => setMessage(done))
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Android could not set this wallpaper.'))
      .finally(() => setBusy(null));
  };

  const startLive = () => {
    if (slideshow.length === 0) {
      setError('This photo has no readable device location.');
      return;
    }
    setBusy('live');
    setError(null);
    setMessage(null);
    void deviceScanner
      .setLiveWallpaper(slideshow.flatMap((entry) => (entry.sourcePath ? [entry.sourcePath] : [])))
      .then(() => setMessage("Android's live wallpaper preview is open. Tap “Set wallpaper” there to finish."))
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Android could not open the live wallpaper preview.'))
      .finally(() => setBusy(null));
  };

  const canSet = getPlatform().kind === 'capacitor';

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/60" role="presentation" onClick={onClose}>
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Set wallpaper"
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-md rounded-t-2xl border border-[var(--border)] bg-[var(--surface)] p-4 pb-[calc(1rem+var(--safe-area-bottom))] text-[var(--text)] shadow-2xl sm:mb-6 sm:rounded-2xl"
      >
        <div className="mb-3 flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold">Set as wallpaper</h2>
            <p className="mt-0.5 truncate text-xs text-[var(--muted)]">{photo.title || 'Selected photo'}</p>
          </div>
          <button
            type="button"
            aria-label="Close wallpaper options"
            onClick={onClose}
            className="grid size-9 shrink-0 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--hover)]"
          >
            <X aria-hidden size={16} />
          </button>
        </div>

        {(message || error) && (
          <p
            role={error ? 'alert' : 'status'}
            className={`mb-3 rounded-lg px-3 py-2 text-xs ${error ? 'bg-[var(--danger-soft)] text-[var(--danger)]' : 'bg-[var(--surface-2)] text-[var(--muted)]'}`}
          >
            {error ?? message}
          </p>
        )}

        <div className="grid gap-2">
          <WallpaperButton
            icon={<Smartphone aria-hidden size={17} />}
            label="Home screen"
            hint="Android may open a crop preview first"
            busy={busy === 'home'}
            disabled={!canSet || busy !== null}
            onClick={() => apply('home', 'Home-screen wallpaper set.')}
          />
          <WallpaperButton
            icon={<Lock aria-hidden size={17} />}
            label="Lock screen"
            hint="Needs Android 7 or later"
            busy={busy === 'lock'}
            disabled={!canSet || busy !== null}
            onClick={() => apply('lock', 'Lock-screen wallpaper set.')}
          />
          <WallpaperButton
            icon={<Wallpaper aria-hidden size={17} />}
            label="Home and lock screen"
            hint="One image on both screens"
            busy={busy === 'both'}
            disabled={!canSet || busy !== null}
            onClick={() => apply('both', 'Home-screen and lock-screen wallpaper set.')}
          />
          <WallpaperButton
            icon={<ImagePlay aria-hidden size={17} />}
            label="Live wallpaper"
            hint={`Fades through ${slideshow.length} ${slideshow.length === 1 ? 'photo' : 'photos'}, starting here`}
            busy={busy === 'live'}
            disabled={!canSet || busy !== null}
            onClick={startLive}
          />
        </div>

        {!canSet && (
          <p className="mt-3 text-xs text-[var(--muted)]">Changing the wallpaper needs the Android app.</p>
        )}
      </section>
    </div>
  );
}

function WallpaperButton({
  icon,
  label,
  hint,
  busy,
  disabled,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  hint: string;
  busy: boolean;
  disabled: boolean;
  onClick(): void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex min-h-14 w-full items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-left disabled:opacity-50"
    >
      <span aria-hidden="true" className="text-[var(--accent-files)]">
        {busy ? <LoaderCircle size={17} className="animate-spin" /> : icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{label}</span>
        <span className="mt-0.5 block truncate text-xs text-[var(--muted)]">{hint}</span>
      </span>
    </button>
  );
}
