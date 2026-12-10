import { ChevronRight, FileText, Folder, Image, Music2, PlayCircle } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { OgItem } from '../../types/OgItem';
import type { StorageVolumeInfo } from '../../types/StorageVolume';
import { folderNodeAt, matchesFolder, volumeIdOf, type FolderNode } from '../../services/storageVolumes';

interface FolderSection {
  volume: StorageVolumeInfo;
  nodes: FolderNode[];
}

interface FolderBrowserProps {
  sections: FolderSection[];
  files: OgItem[];
  path: string;
  onNavigate: (path: string) => void;
  onOpenFile: (item: OgItem) => void;
}

const KIND_ICON: Record<OgItem['kind'], LucideIcon> = {
  note: FileText,
  audio: Music2,
  video: PlayCircle,
  document: FileText,
  image: Image,
  archive: Folder,
};

function sampleFiles(files: OgItem[], node: FolderNode): OgItem[] {
  return files
    .filter((item) => matchesFolder(item, node.path))
    .sort((left, right) => left.title.localeCompare(right.title))
    .slice(0, 2);
}

function FolderCard({ node, files, onOpen }: {
  node: FolderNode;
  files: OgItem[];
  onOpen: () => void;
}) {
  const samples = sampleFiles(files, node);
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex min-h-24 w-full items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5 text-left transition-colors hover:bg-[var(--hover)] focus-visible:outline focus-visible:outline-[var(--focus-ring-width)] focus-visible:outline-[var(--focus-ring-color)]"
      >
        <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-[var(--folder-icon-soft)] text-[var(--folder-icon)]">
          <Folder aria-hidden size={34} fill="currentColor" strokeWidth={1.5} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className="truncate text-sm font-semibold">{node.name}</span>
            <span className="shrink-0 text-xs tabular-nums text-[var(--muted)]">{node.count}</span>
          </span>
          {samples.length > 0 && (
            <span className="mt-2 block space-y-1">
              {samples.map((item) => {
                const Icon = KIND_ICON[item.kind] ?? FileText;
                return (
                  <span key={item.id} className="flex items-center gap-1.5 text-xs text-[var(--muted)]">
                    <Icon aria-hidden size={12} className="shrink-0" />
                    <span className="truncate">{item.title}</span>
                  </span>
                );
              })}
            </span>
          )}
        </span>
        <ChevronRight aria-hidden size={16} className="shrink-0 text-[var(--muted-2)]" />
      </button>
    </li>
  );
}

export function FolderBrowser({ sections, files, path, onNavigate, onOpenFile }: FolderBrowserProps) {
  const parts = path.split('/').filter(Boolean);
  const activeSection = path
    ? sections.find((section) => folderNodeAt(section.nodes, path)) ?? null
    : null;
  const current = activeSection ? folderNodeAt(activeSection.nodes, path) : null;
  const childFolders = current?.children ?? [];
  const here = files.filter((item) => matchesFolder(item, path) && item.metadata.relativePath === path);
  const visibleSections = path && activeSection ? [activeSection] : sections;

  return (
    <div className="space-y-4">
      {path && (
        <nav aria-label="Folder breadcrumb" className="no-scrollbar flex min-h-11 items-center gap-1 overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm">
          <button type="button" onClick={() => onNavigate('')} className="shrink-0 font-medium text-[var(--accent-ink)] hover:underline">
            All folders
          </button>
          {parts.map((part, index) => (
            <span key={`${part}-${index}`} className="flex shrink-0 items-center gap-1">
              <span aria-hidden="true" className="text-[var(--muted-2)]">/</span>
              <button
                type="button"
                onClick={() => onNavigate(parts.slice(0, index + 1).join('/'))}
                aria-current={index === parts.length - 1 ? 'page' : undefined}
                className={index === parts.length - 1 ? 'font-medium text-[var(--text)]' : 'text-[var(--accent-ink)] hover:underline'}
              >
                {part}
              </button>
            </span>
          ))}
        </nav>
      )}

      {visibleSections.map(({ volume, nodes }) => {
        const rootNodes = path ? childFolders : nodes;
        const sectionFiles = files.filter((item) => volumeIdOf(item) === volume.id);
        const sectionHere = here.filter((item) => volumeIdOf(item) === volume.id);
        const hasFiles = path && sectionHere.length > 0;
        if (rootNodes.length === 0 && !hasFiles && volume.state !== 'unmounted') return null;
        return (
          <section key={volume.id} aria-label={`Folders on ${volume.label}`}>
            <div className="mb-2 flex items-center justify-between gap-3 px-1">
              <h2 className="og-section-label text-sm text-[var(--muted-2)]">{volume.label}</h2>
              {volume.state === 'unmounted' && (
                <span className="text-xs text-[var(--danger)]">SD card not found</span>
              )}
            </div>
            {rootNodes.length > 0 && (
              <ul className="space-y-3">
                {rootNodes.map((node) => (
                  <FolderCard
                    key={node.path}
                    node={node}
                    files={sectionFiles}
                    onOpen={() => onNavigate(node.path)}
                  />
                ))}
              </ul>
            )}
            {hasFiles && (
              <ul className="mt-3 divide-y divide-[var(--border)] overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
                {sectionHere.map((item) => {
                  const Icon = KIND_ICON[item.kind] ?? FileText;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => onOpenFile(item)}
                        className="flex min-h-14 w-full items-center gap-3 px-3 text-left hover:bg-[var(--hover)] focus-visible:outline focus-visible:outline-[var(--focus-ring-width)] focus-visible:outline-[var(--focus-ring-color)]"
                      >
                        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[var(--surface-2)] text-[var(--muted)]">
                          <Icon aria-hidden size={18} />
                        </span>
                        <span className="min-w-0 flex-1 truncate text-sm">{item.title}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
