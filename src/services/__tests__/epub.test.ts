import { describe, expect, it } from 'vitest';
import { chapterText, parseContainer, parseOpf, resolveHref } from '../epub';

const CONTAINER = `<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`;

const OPF = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>Dune</dc:title>
    <dc:creator>Frank Herbert</dc:creator>
  </metadata>
  <manifest>
    <item id="c1" href="Text/chapter1.xhtml" media-type="application/xhtml+xml"/>
    <item id="c2" href="Text/chapter2.xhtml" media-type="application/xhtml+xml"/>
    <item id="css" href="Styles/style.css" media-type="text/css"/>
  </manifest>
  <spine>
    <itemref idref="c1"/>
    <itemref idref="c2"/>
  </spine>
</package>`;

describe('resolveHref', () => {
  it('resolves relative and parent paths against the package file', () => {
    expect(resolveHref('OEBPS/content.opf', 'Text/ch1.xhtml')).toBe('OEBPS/Text/ch1.xhtml');
    expect(resolveHref('OEBPS/content.opf', '../Text/ch1.xhtml')).toBe('Text/ch1.xhtml');
    expect(resolveHref('content.opf', './Text/ch1.xhtml#part2')).toBe('Text/ch1.xhtml');
  });
});

describe('parseContainer', () => {
  it('finds the package document', () => {
    expect(parseContainer(CONTAINER)).toBe('OEBPS/content.opf');
    expect(parseContainer('not xml')).toBeNull();
  });
});

describe('parseOpf', () => {
  it('reads metadata and the spine order, ignoring non-spine manifest items', () => {
    const pkg = parseOpf(OPF, 'OEBPS/content.opf');
    expect(pkg.title).toBe('Dune');
    expect(pkg.author).toBe('Frank Herbert');
    expect(pkg.spine).toEqual(['OEBPS/Text/chapter1.xhtml', 'OEBPS/Text/chapter2.xhtml']);
  });
});

describe('chapterText', () => {
  it('extracts headings and paragraphs and drops scripts and styles', () => {
    const chapter = chapterText(`<html><head><title>One</title><style>p{color:red}</style></head>
      <body><h1>Chapter One</h1><p>Paul &amp; Jessica</p><p>Another<br/>line</p><script>alert(1)</script></body></html>`);

    expect(chapter.title).toBe('Chapter One');
    expect(chapter.text).toContain('Paul & Jessica');
    expect(chapter.text).toContain('Another');
    expect(chapter.text).toContain('line');
    expect(chapter.text).not.toContain('alert(1)');
    expect(chapter.text).not.toContain('color:red');
  });
});
