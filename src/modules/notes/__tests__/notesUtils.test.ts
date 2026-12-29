import { describe, expect, it } from 'vitest';
import {
  applyPatch,
  dailyKey,
  filterNotes,
  findBacklinks,
  findDaily,
  highlightParts,
  makeNote,
  matchesQuery,
  openTaskCount,
  parseQuery,
  parseTags,
  readingTime,
  relativeDate,
  removeTag,
  noteExcerpt,
  snippet,
  sortNotes,
  stripMarkdown,
  toggleTaskAtLine,
  wordCount,
} from '../notesUtils';

describe('parseTags', () => {
  it('extracts tags, nests, dedupes and ignores issue numbers', () => {
    expect(parseTags('a #work/og and #work/og #life #1 #ok-tag')).toEqual([
      'work/og',
      'life',
      'ok-tag',
    ]);
  });
});

describe('makeNote / applyPatch', () => {
  it('derives title and tags from the body', () => {
    const note = makeNote({ body: '# Hello\n\n- [ ] thing #todo' });
    expect(note.kind).toBe('note');
    expect(note.mime).toBe('text/markdown');
    expect(note.title).toBe('Hello');
    expect(note.tags).toEqual(['todo']);
    expect(note.metadata.words).toBe(wordCount('# Hello\n\n- [ ] thing #todo'));
    expect(note.flags.pinned).toBe(false);
  });

  it('syncs tags and body metadata on patch', () => {
    const note = makeNote({ body: 'plain' });
    const next = applyPatch(note, { body: 'now #work', hidden: true }, note.modifiedAt + 1000);
    expect(next.tags).toEqual(['work']);
    expect(next.metadata.body).toBe('now #work');
    expect(next.flags.hidden).toBe(true);
    expect(next.modifiedAt).toBeGreaterThan(note.modifiedAt);
  });
});

describe('queries', () => {
  const now = Date.parse('2026-11-13T12:00:00');
  const base = makeNote({
    body: '# Tasks\n\n- [ ] write tests #work\n- [x] ship it\n\nA "quiet phrase" here.',
    pinned: true,
  }, now);

  it('parses operators', () => {
    const parsed = parseQuery('#work @todo is:pinned "quiet phrase" -draft before:2026-12-01');
    expect(parsed.tags).toEqual(['work']);
    expect(parsed.todo).toBe(true);
    expect(parsed.pinned).toBe(true);
    expect(parsed.terms).toEqual(['quiet phrase']);
    expect(parsed.excludeTerms).toEqual(['draft']);
    expect(parsed.before).toBe(Date.parse('2026-12-01'));
  });

  it('matches tags, tasks, pinned, phrases and excludes', () => {
    expect(matchesQuery(base, '#work')).toBe(true);
    expect(matchesQuery(base, '@todo')).toBe(true);
    expect(matchesQuery(base, 'is:pinned')).toBe(true);
    expect(matchesQuery(base, '"quiet phrase"')).toBe(true);
    expect(matchesQuery(base, '-draft')).toBe(true);
    expect(matchesQuery(base, '-ship')).toBe(false);
    expect(matchesQuery(base, '#life')).toBe(false);
  });

  it('filters and sorts', () => {
    const older = makeNote({ body: 'older note', title: 'Alpha' }, now - 1000);
    const list = [base, older];
    expect(filterNotes(list, 'ship')).toEqual([base]);
    expect(sortNotes(list, 'title')[0].title).toBe('Alpha');
    expect(sortNotes(list, 'edited')[0].id).toBe(base.id);
  });
});

describe('dates and tasks', () => {
  it('formats relative dates', () => {
    const now = Date.now();
    expect(relativeDate(now - 30_000, now)).toBe('just now');
    expect(relativeDate(now - 5 * 60_000, now)).toBe('5m ago');
    expect(relativeDate(now - 3 * 3_600_000, now)).toBe('3h ago');
  });

  it('builds local daily keys and finds daily notes', () => {
    expect(dailyKey(new Date(2026, 10, 13))).toBe('2026-11-13');
    const daily = makeNote({ body: 'today', metadata: { dailyDate: '2026-11-13' } });
    expect(findDaily([daily], '2026-11-13')?.id).toBe(daily.id);
  });

  it('toggles task checkboxes by line', () => {
    const text = '- [ ] one\n- [x] two';
    expect(toggleTaskAtLine(text, 0)).toBe('- [x] one\n- [x] two');
    expect(toggleTaskAtLine(text, 1)).toBe('- [ ] one\n- [ ] two');
    expect(openTaskCount(text)).toBe(1);
  });
});

describe('snippets and highlight', () => {
  it('strips markdown to plain text', () => {
    expect(stripMarkdown('# Title\n\n**bold** and `code` [link](https://x)')).toBe(
      'Title bold and code link',
    );
    expect(snippet('# Title\n\nBody text', 8)).toBe('Title B…');
  });

  it('strips duplicated leading titles and task markers from noteExcerpt', () => {
    expect(noteExcerpt('# Weekend plans\n- [ ] Fix the bike light\n- [x] Call shop', 'Weekend plans')).toBe(
      'Fix the bike light Call shop',
    );
    expect(noteExcerpt('# Lemon pasta\nZest two lemons.', 'Recipe: lemon pasta')).toBe('Zest two lemons.');
  });

  it('splits text around the first query match', () => {
    expect(highlightParts('hello world', 'world')).toEqual([
      { text: 'hello ', match: false },
      { text: 'world', match: true },
    ]);
    expect(highlightParts('hello', 'zzz')).toEqual([{ text: 'hello', match: false }]);
  });

  it('removes a tag token', () => {
    expect(removeTag('keep #work/og and #life', 'work/og')).toBe('keep and #life');
  });
});

describe('reading time', () => {
  it('rounds to at least one minute', () => {
    expect(readingTime(0)).toBe(1);
    expect(readingTime(400)).toBe(2);
  });
});

describe('findBacklinks', () => {
  it('finds notes that mention this one, ignoring case and aliases', () => {
    const target = makeNote({ title: 'Roadmap', body: 'The plan.' });
    const aliased = makeNote({ title: 'Meeting', body: 'See [[roadmap|the plan]] for context.' });
    const unrelated = makeNote({ title: 'Other', body: 'No links here.' });
    const links = findBacklinks([target, aliased, unrelated], target);
    expect(links.map((link) => link.title)).toEqual(['Meeting']);
    expect(links[0].excerpt).toContain('the plan');
  });

  it('skips self references and trashed notes', () => {
    const target = makeNote({ title: 'Roadmap', body: 'Links to [[Roadmap]] itself.' });
    const trashed = makeNote({ title: 'Old', body: '[[Roadmap]]', metadata: { deletedAt: Date.now() } });
    expect(findBacklinks([target, trashed], target)).toEqual([]);
  });
});
