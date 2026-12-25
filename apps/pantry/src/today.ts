import { liveQuery } from 'dexie';
import { saveToday, type TodayData } from '../../../shared/today';
import type { Repo } from './data/repo';

/** Enough for the soonest few weeks, without a long list in storage. */
const MOST = 40;

/** What the Hub's Today screen shows for Pantry. */
export async function summarize(repo: Repo): Promise<TodayData['pantry']> {
  const expiring = (await repo.listItems())
    .filter((i) => i.expiresOn && i.name && i.quantity > 0)
    .map((i) => ({ name: i.name, date: i.expiresOn! }))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, MOST);
  return { expiring };
}

/** Saves the summary now and after every change, for as long as the app is open. */
export function keepToday(repo: Repo): void {
  liveQuery(() => summarize(repo)).subscribe({ next: (data) => saveToday('pantry', data), error: (e) => console.error('The Hub summary failed', e) });
}
