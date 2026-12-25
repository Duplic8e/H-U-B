import type { TodayData } from '../../../shared/today';
import { todayLocal } from './core/dates';
import type { Repo } from './data/repo';
import { computeDue, type DueResult } from './engine/due';

/** What the Hub's Today screen shows for Torque. Items with no history are left to Torque's own dashboard. */
export function summarize(due: DueResult | null): TodayData['torque'] {
  const services: TodayData['torque']['services'] = [];
  for (const i of due?.items ?? []) {
    if (i.status !== 'inspect' && !i.unknownBaseline) services.push({ name: i.name, status: i.status, date: i.projectedDate });
  }
  return { services };
}

/** The same, straight from the database, for when no screen is open. */
export async function summarizeStored(repo: Repo): Promise<TodayData['torque']> {
  const vehicle = await repo.getVehicle();
  if (!vehicle) return summarize(null);
  const [items, records, readings, settings] = await Promise.all([
    repo.listItems(vehicle.id), repo.listRecords(vehicle.id), repo.listReadings(vehicle.id), repo.getSettings(),
  ]);
  return summarize(computeDue({ today: todayLocal(), vehicle, items, records, readings, settings }));
}
