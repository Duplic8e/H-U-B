import { liveQuery } from 'dexie';
import { localDay, saveToday, type TodayData } from '../../../shared/today';
import type { Repo } from './data/repo';
import { nextRoutine } from './data/rotation';

/** What the Hub's Today screen shows for Lift. */
export async function summarize(repo: Repo): Promise<TodayData['lift']> {
  const [routines, finished, active] = await Promise.all([repo.listRoutines(), repo.finishedWorkouts(), repo.activeWorkout()]);
  const next = nextRoutine(routines, finished);
  const last = finished[0]?.finishedAt;
  return {
    active: active?.name,
    next: next && { name: next.name, exercises: next.items.length, sets: next.items.reduce((n, i) => n + i.sets, 0) },
    lastDay: last && localDay(new Date(last)),
  };
}

/** Saves the summary now and after every change, for as long as the app is open. */
export function keepToday(repo: Repo): void {
  liveQuery(() => summarize(repo)).subscribe({ next: (data) => saveToday('lift', data), error: (e) => console.error('The Hub summary failed', e) });
}
