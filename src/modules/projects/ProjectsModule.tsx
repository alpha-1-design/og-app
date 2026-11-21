import { useEffect, useMemo } from 'react';
import { AlertTriangle, Check, FolderKanban, Layers, ScrollText } from 'lucide-react';
import { EmptyState } from '../../components/ui/EmptyState';
import type { OgItem } from '../../types/OgItem';
import type { AttentionEntry } from '../../services/discovery/inbox';
import { groupDuplicates } from '../../services/discovery/duplicates';
import { buildOrganizationPlan, DEFAULT_RULES } from '../../services/discovery/rules';
import { useLibraryStore } from '../../store/useLibraryStore';

interface ProjectsModuleProps {
  items: OgItem[];
}

export function ProjectsModule({ items }: ProjectsModuleProps) {
  const initialized = useLibraryStore((state) => state.initialized);
  const initialize = useLibraryStore((state) => state.initialize);

  useEffect(() => {
    if (!initialized) void initialize().catch(() => undefined);
  }, [initialized, initialize]);

  const visibleItems = useMemo(
    () => items.filter((item) => !item.flags.vault && !item.flags.hidden && !(item.kind === 'note' && typeof item.metadata.deletedAt === 'number')),
    [items],
  );

  const collections = useMemo(() => {
    const byCollection = new Map<string, OgItem[]>();
    for (const item of visibleItems) {
      for (const name of item.collections) byCollection.set(name, [...(byCollection.get(name) ?? []), item]);
    }
    return [...byCollection.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [visibleItems]);

  const plan = useMemo(() => {
    const entries = buildOrganizationPlan(visibleItems, DEFAULT_RULES);
    const byRule = new Map<string, number>();
    for (const entry of entries) byRule.set(entry.ruleName, (byRule.get(entry.ruleName) ?? 0) + 1);
    return [...byRule.entries()];
  }, [visibleItems]);

  const attention = useMemo<AttentionEntry[]>(() => {
    const duplicates = groupDuplicates(visibleItems).map((group) => ({
      source: 'duplicates' as const,
      reason: group.reason,
      count: group.items.length,
      detail: group.items.map((item) => item.title).join(', '),
    }));
    const orphans = visibleItems.filter(
      (item) => item.kind === 'document' && item.collections.length === 0 && /(?:^|[\\/])downloads?(?:[\\/]|$)/i.test(item.sourcePath ?? ''),
    );
    return [
      ...duplicates,
      ...(orphans.length > 0
        ? [{
            source: 'orphan' as const,
            reason: 'unreviewed-downloads',
            count: orphans.length,
            detail: orphans.map((item) => item.title).slice(0, 5).join(', '),
          }]
        : []),
    ];
  }, [visibleItems]);

  const isEmpty = attention.length === 0 && collections.length === 0 && plan.length === 0;

  return (
    <section className="flex h-full flex-col overflow-y-auto bg-[var(--bg)] px-4 pb-[calc(var(--space-16)+var(--space-10)+var(--safe-area-bottom))] pt-4 sm:px-6">
      <div className="mx-auto w-full max-w-4xl">
        <h1 className="sr-only">Projects</h1>
        <p className="mb-4 text-sm text-[var(--muted)]">Duplicates, collections and tidy-up suggestions for your library.</p>

        {isEmpty ? (
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
            <EmptyState
              icon={Layers}
              art="projects"
              tone={{ icon: 'var(--accent-files)', soft: 'var(--accent-files-soft)' }}
              title="Nothing to tidy yet"
              description="Duplicates, collections and organisation suggestions appear here once your library has items."
            />
          </div>
        ) : (
        <div className="space-y-6">
        <section aria-labelledby="attention-heading">
          <h2 id="attention-heading" className="mb-3 flex items-center gap-2 text-base font-semibold">
            {attention.length === 0
              ? <><Check size={15} className="text-[var(--accent)]" /> All clear</>
              : <><AlertTriangle size={15} className="text-[var(--accent)]" /> Needs attention</>}
          </h2>
          {attention.length === 0 ? (
            <p className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--muted)]">
              Nothing needs your attention right now.
            </p>
          ) : (
            <ul className="space-y-2">
              {attention.map((entry) => (
                <li key={`${entry.source}-${entry.reason}`} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-sm font-medium capitalize">{entry.reason.replace(/-/g, ' ')}</span>
                    <span className="text-xs tabular-nums text-[var(--muted)]">{entry.count}</span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-[var(--muted)]">{entry.detail}</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="collections-heading">
          <h2 id="collections-heading" className="mb-3 flex items-center gap-2 text-base font-semibold">
            <Layers size={15} className="text-[var(--accent)]" /> Collections
          </h2>
          {collections.length === 0 ? (
            <p className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--muted)]">
              Tag items into collections from Files to see them grouped here.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {collections.map(([name, members]) => (
                <article key={name} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="min-w-0 truncate text-sm font-medium">{name}</h3>
                    <span className="text-xs tabular-nums text-[var(--muted)]">{members.length}</span>
                  </div>
                  <ul className="mt-2 space-y-1">
                    {members.slice(0, 5).map((item) => (
                      <li key={item.id} className="truncate text-xs text-[var(--muted)]">
                        {item.title || 'Untitled'}
                      </li>
                    ))}
                    {members.length > 5 && <li className="text-xs text-[var(--muted)]">+{members.length - 5} more</li>}
                  </ul>
                </article>
              ))}
            </div>
          )}
        </section>

        <section aria-labelledby="rules-heading">
          <h2 id="rules-heading" className="mb-3 flex items-center gap-2 text-base font-semibold">
            <ScrollText size={15} className="text-[var(--accent)]" /> Organization previews
          </h2>
          {plan.length === 0 ? (
            <p className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--muted)]">
              No default rule matches your library yet.
            </p>
          ) : (
            <ul className="space-y-2">
              {plan.map(([ruleName, count]) => (
                <li key={ruleName} className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
                  <span className="min-w-0 truncate text-sm">{ruleName}</span>
                  <span className="inline-flex items-center gap-1.5 text-xs text-[var(--muted)]">
                    <FolderKanban size={13} /> {count}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
        </div>
        )}
      </div>
    </section>
  );
}