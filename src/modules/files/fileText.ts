import type { OgItem } from '../../types/OgItem';

/** Extensions that are text even when the provider reports a generic mime. */
const TEXT_EXTENSIONS = new Set([
  '.txt', '.text', '.md', '.markdown', '.mdown', '.csv', '.tsv', '.json', '.jsonl',
  '.xml', '.yml', '.yaml', '.toml', '.ini', '.cfg', '.conf', '.properties', '.env',
  '.log', '.srt', '.vtt', '.sql', '.graphql', '.gql',
  '.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.py', '.rb', '.php', '.java', '.kt',
  '.kts', '.c', '.h', '.cc', '.cpp', '.hpp', '.cs', '.go', '.rs', '.swift', '.sh',
  '.bash', '.zsh', '.bat', '.ps1', '.html', '.htm', '.css', '.scss', '.less', '.svg',
]);

/** Text mimes worth rendering in-app; everything else stays a document. */
const TEXT_MIMES = new Set([
  'application/json',
  'application/ld+json',
  'application/xml',
  'application/javascript',
  'application/x-javascript',
  'application/x-yaml',
  'application/yaml',
  'application/x-sh',
  'application/sql',
  'application/x-httpd-php',
  'image/svg+xml',
]);

export function isEpubFile(item: OgItem): boolean {
  const mime = (item.mime ?? '').trim().toLowerCase();
  return mime === 'application/epub+zip' || item.title.toLowerCase().endsWith('.epub');
}

export function isTextFile(item: OgItem): boolean {
  const mime = (item.mime ?? '').trim().toLowerCase();
  if (mime.startsWith('text/')) return true;
  if (TEXT_MIMES.has(mime)) return true;
  const dot = item.title.lastIndexOf('.');
  if (dot < 0) return false;
  return TEXT_EXTENSIONS.has(item.title.slice(dot).toLowerCase());
}
