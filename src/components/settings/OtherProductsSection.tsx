import { ArrowUpRight, ExternalLink, Globe2, Monitor, ShieldCheck, Sparkles, type LucideIcon } from 'lucide-react';

const WEBSITE_URL = 'https://alpha1studio.vercel.app/';
const ALL_PROJECTS_URL = 'https://github.com/alpha-1-design';

const PRODUCTS: { name: string; description: string; url: string; icon: LucideIcon }[] = [
  {
    name: 'BLACKBOX',
    description: 'Offline secrets manager, journal and 2FA authenticator.',
    url: 'https://github.com/alpha-1-design/BLACKBOX',
    icon: ShieldCheck,
  },
  {
    name: 'GIA',
    description: 'A private AI workspace that runs on your device.',
    url: 'https://alpha-1-design.github.io/gia-app/',
    icon: Sparkles,
  },
  {
    name: 'GIA Cowork',
    description: 'The desktop counterpart, with a real terminal and filesystem.',
    url: 'https://gia-cowork.vercel.app',
    icon: Monitor,
  },
];

const linkClass =
  'inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border)] px-3.5 text-sm font-medium hover:bg-[var(--hover)]';

/** Quiet, opt-in links to the rest of the Alpha1 Studio catalogue. */
export function OtherProductsSection() {
  return (
    <section aria-labelledby="other-products-heading" className="space-y-3">
      <h2
        id="other-products-heading"
        className="text-[13px] font-semibold uppercase tracking-[0.14em] text-[var(--muted-2)]"
      >
        Try our other products
      </h2>

      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-ink)]">
            <Globe2 size={19} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold">Alpha1 Studio</p>
            <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
              More private, on-device tools from the people who make OG.
            </p>
            <a
              href={WEBSITE_URL}
              target="_blank"
              rel="noreferrer"
              className="og-glass-btn mt-3 inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-xs font-semibold text-[var(--bg)]"
            >
              Visit website
              <ExternalLink size={13} aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        {PRODUCTS.map(({ name, description, url, icon: Icon }) => (
          <a
            key={name}
            href={url}
            target="_blank"
            rel="noreferrer"
            aria-label={`Open ${name} in a browser`}
            className="group flex min-h-[104px] flex-col justify-between gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5 transition-colors hover:bg-[var(--hover)]"
          >
            <span className="flex items-center gap-2 text-sm font-semibold">
              <Icon size={17} className="text-[var(--accent-ink)]" aria-hidden="true" />
              {name}
              <ArrowUpRight
                size={14}
                className="ml-auto text-[var(--muted-2)] transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 motion-reduce:transition-none"
                aria-hidden="true"
              />
            </span>
            <span className="text-xs leading-relaxed text-[var(--muted)]">{description}</span>
          </a>
        ))}
      </div>

      <a href={ALL_PROJECTS_URL} target="_blank" rel="noreferrer" className={linkClass}>
        See all projects
        <ExternalLink size={14} className="text-[var(--muted-2)]" aria-hidden="true" />
      </a>
    </section>
  );
}
