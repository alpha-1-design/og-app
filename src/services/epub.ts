import { deviceScanner } from '../platform/capacitor/deviceScanner';

export interface EpubChapter {
  title: string;
  text: string;
}

export interface ParsedEpub {
  title: string;
  author: string;
  chapters: EpubChapter[];
  truncated: boolean;
}

function decodeBase64(value: string): string {
  const binary = atob(value.replace(/\s/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new TextDecoder('utf-8').decode(bytes);
}

function normalizeName(name: string): string {
  return name.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
}

/** `../Text/ch1.xhtml` relative to `OEBPS/` becomes `Text/ch1.xhtml`. */
export function resolveHref(baseFile: string, href: string): string {
  const cleanHref = href.split('#')[0];
  if (!cleanHref) return '';
  const baseDir = baseFile.includes('/') ? baseFile.slice(0, baseFile.lastIndexOf('/')) : '';
  const segments = `${baseDir}/${cleanHref}`.split('/');
  const resolved: string[] = [];
  for (const segment of segments) {
    if (!segment || segment === '.') continue;
    if (segment === '..') resolved.pop();
    else resolved.push(segment);
  }
  return resolved.join('/');
}

function parseXml(xml: string): Document | null {
  try {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    return doc.getElementsByTagName('parsererror').length > 0 ? null : doc;
  } catch {
    return null;
  }
}

function localName(element: Element): string {
  return (element.localName || element.nodeName || '').toLowerCase();
}

function elementsByLocalName(root: Document | Element, name: string): Element[] {
  const all = root.getElementsByTagName('*');
  const matches: Element[] = [];
  for (let index = 0; index < all.length; index += 1) {
    if (localName(all[index]) === name) matches.push(all[index]);
  }
  return matches;
}

/** `META-INF/container.xml` → path of the package document. */
export function parseContainer(xml: string): string | null {
  const doc = parseXml(xml);
  if (!doc) return null;
  const rootfile = elementsByLocalName(doc, 'rootfile')[0];
  const path = rootfile?.getAttribute('full-path')?.trim();
  return path ? normalizeName(path) : null;
}

export interface OpfPackage {
  title: string;
  author: string;
  /** Spine order as archive entry names. */
  spine: string[];
}

/** Minimal OPF reader: metadata plus the reading order. */
export function parseOpf(opfXml: string, opfPath: string): OpfPackage {
  const doc = parseXml(opfXml);
  if (!doc) return { title: '', author: '', spine: [] };

  const title = elementsByLocalName(doc, 'title')[0]?.textContent?.trim() ?? '';
  const author = elementsByLocalName(doc, 'creator')[0]?.textContent?.trim() ?? '';

  const manifest = new Map<string, string>();
  for (const item of elementsByLocalName(doc, 'item')) {
    const id = item.getAttribute('id');
    const href = item.getAttribute('href');
    if (id && href) manifest.set(id, resolveHref(opfPath, href));
  }

  const spine = elementsByLocalName(doc, 'itemref')
    .map((itemref) => manifest.get(itemref.getAttribute('idref') ?? ''))
    .filter((href): href is string => Boolean(href));

  return { title, author, spine };
}

const BLOCK_TAGS = new Set([
  'p', 'div', 'section', 'article', 'chapter', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'li', 'tr', 'blockquote', 'pre', 'figcaption', 'dd', 'dt', 'br', 'hr', 'table',
]);

/** Turns one XHTML chapter into plain text, keeping paragraph breaks. */
export function chapterText(xhtml: string): EpubChapter {
  const doc = (() => {
    try {
      const parsed = new DOMParser().parseFromString(xhtml, 'application/xhtml+xml');
      if (parsed.getElementsByTagName('parsererror').length === 0) return parsed;
    } catch {
      /* fall through to the HTML parser */
    }
    try {
      return new DOMParser().parseFromString(xhtml, 'text/html');
    } catch {
      return null;
    }
  })();
  if (!doc) return { title: '', text: '' };

  const heading = ['h1', 'h2', 'h3']
    .map((tag) => doc.getElementsByTagName(tag)[0]?.textContent?.trim() ?? '')
    .find(Boolean) ?? '';

  const body = doc.body ?? doc.documentElement;
  const parts: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const value = node.textContent?.replace(/\s+/g, ' ') ?? '';
      if (value.trim()) parts.push(value);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const element = node as Element;
    const name = localName(element);
    if (name === 'script' || name === 'style' || name === 'nav') return;
    if (name === 'img') {
      const alt = element.getAttribute('alt')?.trim();
      if (alt) parts.push(` [image: ${alt}] `);
      return;
    }
    const block = BLOCK_TAGS.has(name);
    if (block) parts.push('\n');
    for (const child of Array.from(element.childNodes)) walk(child);
    if (block) parts.push('\n');
  };
  if (body) walk(body);

  const text = parts
    .join('')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { title: heading, text };
}

/** Reads a book through the native archive reader and assembles its chapters. */
export async function loadEpub(uri: string): Promise<ParsedEpub> {
  const archive = await deviceScanner.readArchiveText(uri);
  const entries = new Map<string, string>();
  for (const entry of archive.entries) {
    entries.set(normalizeName(entry.name), decodeBase64(entry.data));
  }

  const containerPath = entries.has('META-INF/container.xml')
    ? parseContainer(entries.get('META-INF/container.xml') ?? '')
    : null;
  const opfPath = containerPath ?? [...entries.keys()].find((name) => name.toLowerCase().endsWith('.opf')) ?? null;
  if (!opfPath || !entries.has(opfPath)) {
    throw new Error('This EPUB is missing its package document.');
  }

  const pkg = parseOpf(entries.get(opfPath) ?? '', opfPath);
  if (pkg.spine.length === 0) {
    throw new Error('This EPUB has no readable chapters.');
  }

  const chapters = pkg.spine
    .map((href, index) => {
      const xhtml = entries.get(href);
      if (!xhtml) return null;
      const chapter = chapterText(xhtml);
      if (!chapter.text) return null;
      return { title: chapter.title || `Chapter ${index + 1}`, text: chapter.text };
    })
    .filter((chapter): chapter is EpubChapter => chapter !== null);

  if (chapters.length === 0) {
    throw new Error('This EPUB has no readable text. It may be a comic or use scripting.');
  }

  return { title: pkg.title, author: pkg.author, chapters, truncated: archive.truncated };
}
