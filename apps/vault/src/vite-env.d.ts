/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

/** Where the viewer's and the text reader's own files are served, with a trailing slash. */
declare const __PDFJS_LIB__: string;
declare const __OCR_LIB__: string;

interface ImportMetaEnv {
  /** Set by the Hub build: the Hub home page. */
  readonly VITE_HUB_URL?: string;
}

declare module 'pdfjs-dist/legacy/build/pdf.min.mjs' {
  export * from 'pdfjs-dist';
}
