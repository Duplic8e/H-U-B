/**
 * The one Light/Dark setting for the Hub and every app in it.
 *
 * All apps are served from the Hub's origin, so they read the same localStorage entry. It is applied as
 * `data-theme` on <html>, which is what shared/tokens.css (and Ledger's own stylesheet) key their colours on.
 */
export type ThemePreference = 'system' | 'light' | 'dark';

export const HUB_THEME_KEY = 'hub-theme';
/** Ledger's own setting, from before the Hub had one. Used until a theme is picked in the Hub. */
export const LEDGER_THEME_KEY = 'financial-dashboard-theme';

/** Reads the setting and paints it. Self-contained on purpose: shared/vite.ts also inlines this function's
 *  source at the top of every page, so the first paint is already in the right theme. */
export function applyTheme(hubKey: string, ledgerKey: string): 'light' | 'dark' {
  let preference: unknown = null;
  try {
    preference = localStorage.getItem(hubKey);
    if (preference === null) preference = JSON.parse(localStorage.getItem(ledgerKey) || '{}').state?.preference;
  } catch {
    // Storage is blocked or the entry is damaged: follow the device.
  }
  const deviceDark = typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
  const theme = preference === 'dark' || (preference !== 'light' && deviceDark) ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', theme);
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.appendChild(meta);
  }
  meta.content = theme === 'dark' ? '#000000' : '#f2f2f7';
  return theme;
}

/** What was picked in the Hub, or null when nothing has been. */
export function hubTheme(): ThemePreference | null {
  try {
    const saved = localStorage.getItem(HUB_THEME_KEY);
    return saved === 'system' || saved === 'light' || saved === 'dark' ? saved : null;
  } catch {
    return null;
  }
}

/** The setting in force: the Hub's, else the one Ledger already had, else the device's. */
export function readTheme(): ThemePreference {
  const picked = hubTheme();
  if (picked) return picked;
  try {
    const ledger = (JSON.parse(localStorage.getItem(LEDGER_THEME_KEY) ?? '{}') as { state?: { preference?: unknown } }).state?.preference;
    return ledger === 'light' || ledger === 'dark' ? ledger : 'system';
  } catch {
    return 'system';
  }
}

export function saveTheme(preference: ThemePreference): void {
  localStorage.setItem(HUB_THEME_KEY, preference);
  applyTheme(HUB_THEME_KEY, LEDGER_THEME_KEY);
}

/** Calls back whenever the painted theme may have changed: the device switched, another tab changed the
 *  setting, or this page came back from the background or the back button. */
export function onThemeChange(callback: () => void): void {
  if (typeof matchMedia === 'function') matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', callback);
  window.addEventListener('storage', callback);
  window.addEventListener('pageshow', callback);
  document.addEventListener('visibilitychange', callback);
}

/** Keeps this page on the shared theme for as long as it is open. */
export function followTheme(): void {
  const apply = () => { applyTheme(HUB_THEME_KEY, LEDGER_THEME_KEY); };
  apply();
  onThemeChange(apply);
}
