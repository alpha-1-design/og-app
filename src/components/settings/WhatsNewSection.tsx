import { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { APP_VERSION } from '../../config/appInfo';

const SEEN_KEY = 'og.whatsNewSeen';

interface Release {
  version: string;
  date: string;
  highlights: string[];
}

/**
 * Newest first. Written for the person holding the phone: what changed and what
 * it means for them, not a commit list. Keep one entry per shipped version and
 * fold the details of older ones into the entry below when it grows.
 */
const RELEASES: Release[] = [
  {
    version: '0.2.0',
    date: 'December 2026',
    highlights: [
      'Full-screen lyrics: the cover’s own colours drift behind the words, the current line glows, and you can turn the whole board sideways.',
      'Artwork picker: search covers and film posters inside OG, tap the right one and it is saved to that item until you change or remove it.',
      'Lyrics finder: search LRCLIB inside the player and keep the timed sheet you want. Both lookups can be switched off in Settings → Online lookup.',
      'Five-band equalizer in Music and the player, with Flat, Bass, Warm, Vocal, Rock, Pop, Jazz and Classical presets.',
      'Cover and lyric search now asks iTunes, Deezer, LRCLIB and lyrics.ovh, so obscure albums are findable.',
      'The lyrics stage has a moving aurora and stars, follows the song even when the sheet has no timestamps, and the Music list opens as all your songs.',
      'Playlists you build yourself, Albums / Artists / Folders browsing, and multi-select in Music and Movies for batch queue, like, watched and watchlist.',
      'The sleep timer now fades out over its last 15 seconds or stops at the end of the track, and mistimed lyrics can be nudged ±0.5 s without editing the file.',
      'Dark is the default look now, with deeper shadows and a lit edge on cards instead of flat panels.',
      'Videos delete from anywhere, not only from the system gallery: SAF folders and scanned files get their own confirmation.',
      'Search opens instantly and typing stays smooth on large libraries — the index is built once per session and updated in place.',
    ],
  },
  {
    version: '0.1.0',
    date: 'November 2026',
    highlights: [
      'One private library for files, photos, music, films and notes — no account and no cloud.',
      'A document reader that fits the whole page, with sticky notes, citations and an EPUB shelf.',
      'OG Trash, duplicate and hidden-file views, storage insights and a full-screen photo editor.',
      'Passphrase lock with fingerprint unlock, screenshot blocking and private lock-screen notifications.',
      'Alarms and reminders that ring while OG is closed, using any song in the library as the tone.',
    ],
  },
];

function readSeen(): string | null {
  try {
    return localStorage.getItem(SEEN_KEY);
  } catch {
    return null;
  }
}

function writeSeen(version: string): void {
  try {
    localStorage.setItem(SEEN_KEY, version);
  } catch {
    // Storage blocked: the badge simply stays until it works again.
  }
}

export function WhatsNewSection() {
  const [seen, setSeen] = useState<string | null>(() => readSeen());
  const [open, setOpen] = useState(false);
  const unread = seen !== APP_VERSION;

  // Opening the panel is the acknowledgement; the badge clears for next launch.
  useEffect(() => {
    if (!open || !unread) return;
    writeSeen(APP_VERSION);
    setSeen(APP_VERSION);
  }, [open, unread]);

  return (
    <section aria-labelledby="whats-new-heading" className="space-y-3">
      <h2 id="whats-new-heading" className="text-[13px] font-semibold uppercase tracking-[0.14em] text-[var(--muted-2)]">
        What’s new
      </h2>
      <div className="og-card overflow-hidden rounded-2xl">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          className="flex min-h-14 w-full items-center gap-3 px-4 text-left"
        >
          <span
            aria-hidden="true"
            className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-ink)]"
          >
            <Sparkles size={17} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2">
              <span className="truncate text-sm font-semibold">Version {RELEASES[0].version}</span>
              {unread && (
                <span className="rounded-full bg-[var(--accent)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
                  New
                </span>
              )}
            </span>
            <span className="block truncate text-xs text-[var(--muted)]">
              {RELEASES[0].highlights[0]}
            </span>
          </span>
          <span aria-hidden="true" className="shrink-0 text-xs text-[var(--muted-2)]">
            {open ? 'Hide' : 'Show'}
          </span>
        </button>
        {open && (
          <div className="border-t border-[var(--border)] px-4 pb-4 pt-3">
            {RELEASES.map((release) => (
              <div key={release.version} className="mb-4 last:mb-0">
                <p className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold">{release.version}</span>
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--muted-2)]">
                    {release.date}
                  </span>
                </p>
                <ul className="mt-2 space-y-1.5">
                  {release.highlights.map((highlight) => (
                    <li key={highlight} className="flex gap-2 text-xs leading-relaxed text-[var(--muted)]">
                      <span aria-hidden="true" className="mt-1.5 size-1 shrink-0 rounded-full bg-[var(--accent-ink)]" />
                      <span>{highlight}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            <p className="text-[11px] text-[var(--muted-2)]">
              Full history lives in the repository’s HANDOFF log.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
