import { HUB_THEME_KEY, LEDGER_THEME_KEY, applyTheme } from './theme';

/** Vite plugin for the Hub and every app: paints the shared theme before the first frame, and lets the dev
 *  server read this folder. Typed loosely because each app has its own copy of Vite. */
export function hubShared() {
  return {
    name: 'hub-shared',
    config: () => ({ server: { fs: { allow: [decodeURI(new URL('..', import.meta.url).pathname)] } } }),
    transformIndexHtml: () => [
      {
        tag: 'script',
        children: `(${applyTheme.toString()})(${JSON.stringify(HUB_THEME_KEY)}, ${JSON.stringify(LEDGER_THEME_KEY)})`,
        injectTo: 'head-prepend' as const,
      },
    ],
  };
}
