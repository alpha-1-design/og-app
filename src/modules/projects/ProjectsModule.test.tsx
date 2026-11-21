import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '../../test/reactHarness';
import type { OgItem } from '../../types/OgItem';
import { ProjectsModule } from './ProjectsModule';

function item(id: string, overrides: Partial<OgItem> = {}): OgItem {
  return {
    id,
    kind: 'document',
    title: id,
    mime: 'application/pdf',
    size: 100,
    blobKey: null,
    sourceDevice: 'test',
    createdAt: 0,
    modifiedAt: 0,
    tags: [],
    collections: [],
    flags: { pinned: false, hidden: false, vault: false },
    metadata: {},
    ...overrides,
  };
}

afterEach(cleanup);

describe('ProjectsModule', () => {
  it('keeps vault, hidden, and trashed items out of collections and organization previews', () => {
    const secret = item('Private invoice', {
      flags: { pinned: false, hidden: false, vault: true },
      collections: ['Private'],
    });
    const hidden = item('Hidden invoice', {
      flags: { pinned: false, hidden: true, vault: false },
      collections: ['Hidden'],
    });
    const trashed = item('Trashed invoice', {
      kind: 'note',
      mime: 'text/markdown',
      metadata: { deletedAt: 1 },
      collections: ['Trash'],
    });
    const view = render(<ProjectsModule items={[secret, hidden, trashed]} />);

    expect(view.textContent).not.toContain('Private invoice');
    expect(view.textContent).not.toContain('Hidden invoice');
    expect(view.textContent).not.toContain('Trashed invoice');
    expect(view.textContent).not.toContain('Private');
    expect(view.textContent).not.toContain('Hidden');
    expect(view.textContent).not.toContain('Trash');
    expect(view.textContent).not.toContain('hidden-files');
  });

  it('shows an all-clear heading instead of a warning when nothing needs attention', () => {
    const collected = item('Filed report', { collections: ['Reports'] });
    const view = render(<ProjectsModule items={[collected]} />);

    expect(view.textContent).toContain('All clear');
    expect(view.textContent).not.toContain('Needs attention');
  });

  it('shows review counts only for uncollected downloads', () => {
    const download = item('Unfiled thesis', { sourcePath: 'content://downloads/thesis.pdf' });
    const unrelated = item('Unfiled report', { sourcePath: 'content://documents/report.pdf' });
    const view = render(<ProjectsModule items={[download, unrelated]} />);

    expect(view.textContent).toContain('unreviewed downloads');
    expect(view.textContent).toContain('1');
    expect(view.textContent).not.toContain('hidden-files');
    expect(view.textContent).not.toContain('uncollected documents');
  });
});
