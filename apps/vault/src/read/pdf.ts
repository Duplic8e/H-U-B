import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

/** PDF.js, loaded when first needed. The legacy build also runs on older iPhones. */
let lib: Promise<typeof import('pdfjs-dist')> | undefined;
export function pdfjs() {
  return (lib ??= import('pdfjs-dist/legacy/build/pdf.min.mjs').then((m: typeof import('pdfjs-dist')) => {
    m.GlobalWorkerOptions.workerSrc = workerUrl;
    // The viewer module expects the library here.
    (globalThis as { pdfjsLib?: unknown }).pdfjsLib = m;
    return m;
  }));
}

/** Opens a PDF. `enableXfa` is what shows Adobe-only forms, such as Canada's immigration forms, which other
 *  viewers replace with a "Please wait" page. Scripts inside a PDF are never run. */
export async function openPdf(bytes: Uint8Array): Promise<PDFDocumentLoadingTask> {
  const { getDocument } = await pdfjs();
  return getDocument({
    // A copy, because the worker takes the memory it is given.
    data: bytes.slice(),
    enableXfa: true,
    cMapUrl: `${__PDFJS_LIB__}cmaps/`,
    standardFontDataUrl: `${__PDFJS_LIB__}standard_fonts/`,
    wasmUrl: `${__PDFJS_LIB__}wasm/`,
    iccUrl: `${__PDFJS_LIB__}iccs/`,
  });
}

/** Text with its line breaks. */
export async function pageText(doc: PDFDocumentProxy, n: number): Promise<string> {
  const { items } = await (await doc.getPage(n)).getTextContent();
  return items.map((i) => ('str' in i ? i.str + (i.hasEOL ? '\n' : ' ') : '')).join('');
}

export async function pageImage(doc: PDFDocumentProxy, n: number): Promise<HTMLCanvasElement> {
  const page = await doc.getPage(n);
  const natural = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: Math.min(3, 2000 / Math.max(natural.width, natural.height)) });
  const canvas = document.createElement('canvas');
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  await page.render({ canvas, viewport }).promise;
  return canvas;
}
