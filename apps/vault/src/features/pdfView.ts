import 'pdfjs-dist/legacy/web/pdf_viewer.css';
import { openPdf, pdfjs } from '../read/pdf';

export interface PdfControls {
  zoom: (factor: number, origin?: [number, number]) => void;
  close: () => void;
}
interface Events {
  onPage: (n: number, of: number) => void;
  onPassword: (give: (password: string) => void, wrong: boolean) => void;
  onError: () => void;
}

/** iPhones refuse to draw canvases much bigger than this many pixels in total. */
const MAX_PIXELS = 5_242_880;

/** Shows a PDF in `container`, which holds a `.pdfViewer` element. Pages are drawn as they come into view. */
export function showPdf(container: HTMLDivElement, bytes: Uint8Array, { onPage, onPassword, onError }: Events): PdfControls {
  let closed = false;
  const cleanup: Array<() => void> = [];
  const controls: PdfControls = { zoom: () => undefined, close: () => { closed = true; cleanup.splice(0).reverse().forEach((c) => c()); } };

  void (async () => {
    const lib = await pdfjs();
    const { EventBus, PDFLinkService, PDFViewer, LinkTarget } = await import('pdfjs-dist/legacy/web/pdf_viewer.mjs');
    const task = await openPdf(bytes);
    if (closed) return void task.destroy();
    cleanup.push(() => void task.destroy());
    task.onPassword = (give: (p: string) => void, reason: number) => onPassword(give, reason === lib.PasswordResponses.INCORRECT_PASSWORD);
    const doc = await task.promise;
    if (closed) return;

    const eventBus = new EventBus();
    const linkService = new PDFLinkService({ eventBus, externalLinkTarget: LinkTarget.BLANK, externalLinkRel: 'noopener noreferrer nofollow' });
    // Form answers are drawn, not editable: this is for reading.
    const viewer = new PDFViewer({ container, eventBus, linkService, annotationMode: lib.AnnotationMode.ENABLE, maxCanvasPixels: MAX_PIXELS, removePageBorders: true });
    cleanup.push(() => { viewer.setDocument(null as never); });
    linkService.setViewer(viewer);

    let fitted = 1;
    eventBus.on('pagesinit', () => { viewer.currentScaleValue = 'page-width'; fitted = viewer.currentScale; onPage(1, doc.numPages); });
    eventBus.on('pagechanging', ({ pageNumber }: { pageNumber: number }) => onPage(pageNumber, doc.numPages));
    const settle = () => makeReadOnly(container);
    eventBus.on('xfalayerrendered', settle);
    eventBus.on('pagerendered', settle);
    const refit = new ResizeObserver(() => { if (viewer.currentScaleValue === 'page-width') { viewer.currentScaleValue = 'page-width'; fitted = viewer.currentScale; } });
    refit.observe(container);
    cleanup.push(() => refit.disconnect());

    controls.zoom = (factor, origin) => {
      const next = Math.min(fitted * 6, Math.max(fitted, viewer.currentScale * factor));
      if (next === fitted) viewer.currentScaleValue = 'page-width';
      else viewer.updateScale({ scaleFactor: next / viewer.currentScale, origin, drawingDelay: origin ? 300 : undefined });
    };
    viewer.setDocument(doc);
    linkService.setDocument(doc);
  })().catch((e: unknown) => {
    if (closed) return;
    console.warn('A PDF could not be shown', e);
    onError();
  });
  return controls;
}

/** Adobe-only forms are drawn as real form fields. What is typed there would be lost, so they are
 *  switched off: text can still be selected, to copy a number out, and styles.css keeps the rest from being tapped. */
export function makeReadOnly(root: HTMLElement): void {
  root.querySelectorAll<HTMLElement>('.xfaLayer :is(input, textarea, select, button)').forEach((el) => {
    el.tabIndex = -1;
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) el.readOnly = true;
  });
}
