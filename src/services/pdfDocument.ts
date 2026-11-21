import * as pdfjsLib from 'pdfjs-dist';
import PdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?worker';

export interface LoadedPdf {
  doc: pdfjsLib.PDFDocumentProxy;
  numPages: number;
}

let workerStarted = false;

function ensureWorker(): void {
  if (workerStarted || typeof window === 'undefined') return;
  pdfjsLib.GlobalWorkerOptions.workerPort = new PdfWorker();
  workerStarted = true;
}

export async function loadPdf(bytes: ArrayBuffer): Promise<LoadedPdf> {
  ensureWorker();
  // pdf.js transfers the buffer to its worker, which detaches the caller's copy.
  // Give it a private slice so a second open (or a strict-mode re-run) still works.
  const doc = await pdfjsLib.getDocument({ data: bytes.slice(0) }).promise;
  return { doc, numPages: doc.numPages };
}

export interface PageRender {
  /** Resolves when the page has finished painting. */
  done: Promise<void>;
  /** Stops the render so the same canvas can be reused immediately. */
  cancel: () => void;
}

export async function renderPage(
  pdf: LoadedPdf,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  scale = 1.5,
): Promise<PageRender> {
  const page = await pdf.doc.getPage(pageNumber);
  const viewport = page.getViewport({ scale });
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is unavailable.');

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(viewport.width * dpr);
  canvas.height = Math.floor(viewport.height * dpr);
  canvas.style.width = `${viewport.width}px`;
  canvas.style.height = `${viewport.height}px`;

  const task = page.render({
    canvasContext: context,
    viewport,
    transform: dpr === 1 ? undefined : ([dpr, 0, 0, dpr, 0, 0] as const),
  });
  return { done: task.promise, cancel: () => task.cancel() };
}

export async function extractPageText(pdf: LoadedPdf, pageNumber: number): Promise<string> {
  const page = await pdf.doc.getPage(pageNumber);
  const content = await page.getTextContent();
  return content.items.map((item) => ('str' in item ? item.str : '')).join(' ');
}

/** Text for the reflowed reading view, keeping the PDF's line breaks. */
export async function extractReadingText(pdf: LoadedPdf, pageNumber: number): Promise<string> {
  const page = await pdf.doc.getPage(pageNumber);
  const content = await page.getTextContent();
  const text = content.items
    .map((item) => {
      if (!('str' in item)) return '';
      const hasEol = 'hasEOL' in item && item.hasEOL === true;
      return `${item.str}${hasEol ? '\n' : ''}`;
    })
    .join('')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
  return text;
}

/** Finds a matching page from `fromPage`, wrapping once; page numbers are 1-based. */
export async function findInPdf(
  pdf: LoadedPdf,
  query: string,
  fromPage = 1,
  direction: 1 | -1 = 1,
): Promise<number | undefined> {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle || !Number.isFinite(fromPage) || pdf.numPages < 1) return undefined;
  const start = ((Math.trunc(fromPage) - 1) % pdf.numPages + pdf.numPages) % pdf.numPages;
  for (let offset = 0; offset < pdf.numPages; offset += 1) {
    const pageIndex = (start + direction * offset + pdf.numPages) % pdf.numPages;
    const pageNumber = pageIndex + 1;
    if ((await extractPageText(pdf, pageNumber)).toLocaleLowerCase().includes(needle)) return pageNumber;
  }
  return undefined;
}
