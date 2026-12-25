/**
 * What each app leaves on the phone for the Hub's Today screen.
 *
 * An app saves its summary whenever its data changes. The Hub only reads them, so Today works offline and opens
 * no app. Summaries hold dates rather than "in 3 days", because the Hub may read one days after it was saved.
 */
export interface TodayData {
  ledger: {
    /** Rows waiting on the Categorize page. */
    toCategorize: number;
    /** Bills not seen in the transactions yet, soonest first. */
    bills: Array<{ name: string; amount: number; date: string }>;
  };
  torque: {
    /** `date` is when it comes due at the current driving pace (YYYY-MM-DD). */
    services: Array<{ name: string; status: 'ok' | 'soon' | 'overdue'; date?: string }>;
  };
  lift: {
    /** A workout in progress. */
    active?: string;
    next?: { name: string; exercises: number; sets: number };
    /** Local date of the last finished workout. */
    lastDay?: string;
  };
  french: {
    /** Cards coming due, by local date. */
    due: Record<string, number>;
  };
  pantry: {
    /** Items at home that have an expiry date, soonest first. */
    expiring: Array<{ name: string; date: string }>;
  };
}

export type TodayApp = keyof TodayData;

/** Raise this when TodayData changes shape. The Hub ignores summaries from another version. */
const VERSION = 1;
export const todayKey = (app: TodayApp) => `hub-today:${app}`;

export function saveToday<A extends TodayApp>(app: A, data: TodayData[A]): void {
  const text = JSON.stringify({ version: VERSION, data });
  try {
    if (localStorage.getItem(todayKey(app)) !== text) localStorage.setItem(todayKey(app), text);
  } catch {
    // Storage is full or blocked. Today shows the last summary that fitted.
  }
}

export function readToday<A extends TodayApp>(app: A): TodayData[A] | null {
  try {
    const saved = JSON.parse(localStorage.getItem(todayKey(app)) ?? 'null') as { version?: unknown; data?: TodayData[A] } | null;
    return saved?.version === VERSION && saved.data ? saved.data : null;
  } catch {
    return null;
  }
}

/** A Date's local calendar day as YYYY-MM-DD. */
export function localDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
