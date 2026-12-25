import { liveQuery } from 'dexie';
import { localDay, saveToday, type TodayData } from '../../../shared/today';
import type { Repo } from './data/repo';

const DAYS_AHEAD = 30;

/** What the Hub's Today screen shows for French: reviews by the day they come due, overdue ones under their own day. */
export async function summarize(repo: Repo, now = new Date()): Promise<TodayData['french']> {
  const until = localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + DAYS_AHEAD));
  const due: Record<string, number> = {};
  for (const card of (await repo.cardMap()).values()) {
    if (card.stage === 'known') continue;
    const day = localDay(new Date(card.due));
    if (day <= until) due[day] = (due[day] ?? 0) + 1;
  }
  return { due };
}

/** Saves the summary now and after every change, for as long as the app is open. */
export function keepToday(repo: Repo): void {
  liveQuery(() => summarize(repo)).subscribe({ next: (data) => saveToday('french', data), error: (e) => console.error('The Hub summary failed', e) });
}
