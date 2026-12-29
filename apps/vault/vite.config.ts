import { readFileSync, readdirSync, type PathLike } from 'node:fs';
import { extname } from 'node:path';
import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';
import { hubShared } from '../../shared/vite';

// Served from <hub>/vault/; the Hub workflow sets BASE_PATH and VITE_HUB_URL.
const base = process.env.BASE_PATH ?? '/';

const pkg = (name: string) => `node_modules/${name}`;
const version = (name: string) => (JSON.parse(readFileSync(`${pkg(name)}/package.json`, 'utf8')) as { version: string }).version;
const PDFJS = `lib/pdfjs-${version('pdfjs-dist')}/`;
const OCR = `lib/ocr-${version('tesseract.js')}/`;

/** Files the PDF viewer and the text reader load while they run. They are served from this site, so no document
 *  is ever opened with help from another server. The version in the path keeps cached copies honest. */
function libraryFiles(): Map<string, string> {
  const files = new Map<string, string>();
  for (const dir of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
    for (const f of readdirSync(`${pkg('pdfjs-dist')}/${dir}`)) if (!f.startsWith('quickjs')) files.set(`${PDFJS}${dir}/${f}`, `${pkg('pdfjs-dist')}/${dir}/${f}`);
  }
  files.set(`${OCR}worker.min.js`, `${pkg('tesseract.js')}/dist/worker.min.js`);
  // The phone downloads only the one its processor supports.
  for (const kind of ['', '-simd', '-relaxedsimd']) files.set(`${OCR}core/tesseract-core${kind}-lstm.wasm.js`, `${pkg('tesseract.js-core')}/tesseract-core${kind}-lstm.wasm.js`);
  files.set(`${OCR}lang/eng.traineddata.gz`, `${pkg('@tesseract.js-data/eng')}/4.0.0_best_int/eng.traineddata.gz`);
  return files;
}

const TYPES: Record<string, string> = { '.js': 'text/javascript', '.wasm': 'application/wasm' };

function serveLibraries() {
  return {
    name: 'vault-libraries',
    configureServer(server: { middlewares: { use: (fn: (req: { url?: string }, res: { setHeader: (k: string, v: string) => void; end: (b: Buffer) => void }, next: () => void) => void) => void } }) {
      const files = libraryFiles();
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? '').split('?')[0]!.slice(base.length);
        const file = files.get(path);
        if (!file) return next();
        res.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream');
        res.end(readFileSync(file as PathLike));
      });
    },
    generateBundle(this: { emitFile: (f: { type: 'asset'; fileName: string; source: Uint8Array }) => void }) {
      for (const [fileName, file] of libraryFiles()) this.emitFile({ type: 'asset', fileName, source: readFileSync(file) });
    },
  };
}

/** The browser itself refuses to let this app talk to anything but this site and GitHub's API, whatever a
 *  document or a library tries. */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self' blob: data:",
  "connect-src 'self' blob: https://api.github.com",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

function contentPolicy() {
  return {
    name: 'vault-csp',
    apply: 'build' as const,
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head' as const }],
  };
}

export default defineConfig({
  base,
  define: { __PDFJS_LIB__: JSON.stringify(base + PDFJS), __OCR_LIB__: JSON.stringify(base + OCR) },
  plugins: [
    hubShared(),
    preact(),
    contentPolicy(),
    serveLibraries(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/apple-touch-icon.png', 'icons/icon.svg'],
      manifest: {
        name: 'Vault',
        short_name: 'Vault',
        description: 'Private documents, encrypted',
        display: 'standalone',
        start_url: './',
        scope: './',
        theme_color: '#000000',
        background_color: '#000000',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // The viewer works offline from the first visit. The text reader (7 MB) is kept once it has been used.
        globPatterns: ['**/*.{js,mjs,css,html,png,svg,webmanifest}', 'lib/pdfjs-*/{standard_fonts,wasm,iccs}/*'],
        globIgnores: ['lib/ocr-*/**', 'lib/**/LICENSE*', 'lib/**/*_nowasm_fallback.js'],
        maximumFileSizeToCacheInBytes: 4_000_000,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        // Only this app's own code is ever cached here, never a document: those are in IndexedDB, encrypted.
        runtimeCaching: [{ urlPattern: /\/vault\/lib\//, handler: 'CacheFirst', options: { cacheName: 'vault-libraries', expiration: { maxEntries: 60 } } }],
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.ts'],
  },
});
