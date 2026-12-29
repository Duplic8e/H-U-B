import { openPdf, pageImage, pageText } from './pdf';

export interface Extracted { text: string; title?: string }

const PAGES = 3;
/** Fewer letters than this on the first pages means the PDF is a scan. */
const SCAN = 40;

export const isPdf = (mime: string, name = '') => mime === 'application/pdf' || /\.pdf$/i.test(name);
export const isImage = (mime: string) => /^image\//.test(mime);

/** Reads text off pictures, on the phone. */
async function readPictures(pictures: HTMLCanvasElement[]): Promise<string> {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng', 1, {
    workerPath: `${__OCR_LIB__}worker.min.js`,
    corePath: `${__OCR_LIB__}core`,
    langPath: `${__OCR_LIB__}lang`,
    // The default starts the worker from a blob, which this app's content policy forbids.
    workerBlobURL: false,
    cacheMethod: 'none',
  });
  try {
    const out: string[] = [];
    for (const p of pictures) {
      out.push((await worker.recognize(p)).data.text);
      p.width = p.height = 0; // frees the memory now, which iPhones need
    }
    return out.join('\n');
  } finally {
    await worker.terminate();
  }
}

async function toCanvas(blob: Blob): Promise<HTMLCanvasElement> {
  const image = await createImageBitmap(blob);
  const scale = Math.min(1, 2200 / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return canvas;
}

/** The start of a document's text. Anything that cannot be read (a password, an odd format) gives no text, and
 *  the document is then named after its file. */
export async function extract(bytes: Uint8Array<ArrayBuffer>, mime: string, name: string): Promise<Extracted> {
  try {
    if (isPdf(mime, name)) {
      const task = await openPdf(bytes);
      try {
        const doc = await task.promise;
        const pages = Array.from({ length: Math.min(PAGES, doc.numPages) }, (_, i) => i + 1);
        let text = '';
        for (const n of pages) text += `${await pageText(doc, n)}\n`;
        const title = ((await doc.getMetadata()).info as { Title?: string }).Title?.trim() || undefined;
        if (text.replace(/\s/g, '').length < SCAN) {
          const pictures = [];
          for (const n of pages.slice(0, 2)) pictures.push(await pageImage(doc, n));
          text = await readPictures(pictures);
        }
        return { text, title };
      } finally {
        await task.destroy();
      }
    }
    if (isImage(mime)) return { text: await readPictures([await toCanvas(new Blob([bytes], { type: mime }))]) };
    if (/^text\//.test(mime)) return { text: new TextDecoder().decode(bytes.subarray(0, 50_000)) };
  } catch (e) {
    console.warn('Could not read the text of a document', e instanceof Error ? e.name : '');
  }
  return { text: '' };
}
