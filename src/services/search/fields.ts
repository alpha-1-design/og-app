import type { OgItem } from '../../types/OgItem';

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function list(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];
}

/**
 * Everything a search should be allowed to match. Titles alone missed the obvious
 * cases: a track's artist or album, a file's real name when the title was replaced
 * by a tag, the folder it lives in, or a photo's description.
 */
export function searchableFields(item: OgItem): string[] {
  const meta = item.metadata;
  const fields = [
    item.title,
    item.mime,
    item.sourcePath ?? '',
    text(meta.fileName),
    text(meta.originalName),
    text(meta.artist),
    text(meta.artists),
    text(meta.albumArtist),
    text(meta.albumartist),
    text(meta.album),
    text(meta.albumTitle),
    text(meta.relativePath),
    text(meta.folder),
    text(meta.volume),
    text(meta.description),
    text(meta.caption),
    text(meta.summary),
    text(meta.notes),
    text(meta.lyrics),
    ...item.tags,
    ...item.collections,
    ...list(meta.genres),
    ...list(meta.genre),
  ];
  if (item.kind === 'note') {
    fields.push(text(meta.body), text(meta.content), text(meta.markdown));
  }
  return fields.filter(Boolean);
}

/** Case-insensitive "contains" match across every searchable field. */
export function matchesSearch(item: OgItem, query: string): boolean {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return true;
  return searchableFields(item).some((field) => field.toLocaleLowerCase().includes(needle));
}

/** Single haystack for the token index. */
export function searchableText(item: OgItem): string {
  return searchableFields(item).join(' ');
}
