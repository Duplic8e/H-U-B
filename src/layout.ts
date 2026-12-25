import type { HubApp } from './apps';

/** The home page's app tiles: their order, and which are hidden. Kept on this phone. */
export interface Layout { order: string[]; hidden: string[] }

const KEY = 'hub-layout';
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

export function readLayout(): Layout {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { order?: unknown; hidden?: unknown } | null;
    return { order: strings(saved?.order), hidden: strings(saved?.hidden) };
  } catch {
    return { order: [], hidden: [] };
  }
}

export const saveLayout = (layout: Layout) => localStorage.setItem(KEY, JSON.stringify(layout));

/** Every app in the saved order. Apps added since it was saved come last. */
export function arrange(apps: HubApp[], { order }: Layout): HubApp[] {
  const place = (app: HubApp) => (order.includes(app.id) ? order.indexOf(app.id) : order.length);
  return [...apps].sort((a, b) => place(a) - place(b));
}

/** Moves one app a place up (-1) or down (1). */
export function move(apps: HubApp[], layout: Layout, id: string, by: -1 | 1): Layout {
  const order = arrange(apps, layout).map((a) => a.id);
  const from = order.indexOf(id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= order.length) return layout;
  [order[from], order[to]] = [order[to]!, order[from]!];
  return { ...layout, order };
}

export const toggleHidden = (layout: Layout, id: string): Layout => ({
  ...layout,
  hidden: layout.hidden.includes(id) ? layout.hidden.filter((h) => h !== id) : [...layout.hidden, id],
});
