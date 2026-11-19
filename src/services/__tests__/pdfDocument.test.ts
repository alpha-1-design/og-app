import { describe, expect, it, vi } from 'vitest';
import { findInPdf, type LoadedPdf } from '../pdfDocument';

function pdfWithPages(pages: string[]): LoadedPdf {
  return {
    numPages: pages.length,
    doc: {
      getPage: vi.fn(async (pageNumber: number) => ({
        getTextContent: async () => ({ items: [{ str: pages[pageNumber - 1] ?? '' }] }),
      })),
    },
  } as unknown as LoadedPdf;
}

describe('findInPdf', () => {
  it('finds forward from the supplied page and wraps at the end', async () => {
    const pdf = pdfWithPages(['intro', 'needle first', 'middle', 'needle last']);

    expect(await findInPdf(pdf, 'needle', 1, 1)).toBe(2);
    expect(await findInPdf(pdf, 'needle', 3, 1)).toBe(4);
    expect(await findInPdf(pdf, 'needle', 5, 1)).toBe(2);
  });

  it('finds backward and reports no match or empty query', async () => {
    const pdf = pdfWithPages(['needle first', 'middle', 'needle last']);

    expect(await findInPdf(pdf, 'needle', 3, -1)).toBe(3);
    expect(await findInPdf(pdf, 'needle', 2, -1)).toBe(1);
    expect(await findInPdf(pdf, 'missing', 1)).toBeUndefined();
    expect(await findInPdf(pdf, '   ', 1)).toBeUndefined();
  });
});
