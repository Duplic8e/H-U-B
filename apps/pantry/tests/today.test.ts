import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import { PantryDB } from '../src/data/db';
import { createRepo } from '../src/data/repo';
import { summarize } from '../src/today';

it('tells the Hub what is at home with a date, soonest first', async () => {
  const repo = createRepo(new PantryDB('pantry-today'));
  await repo.saveItem({ name: 'Yogurt', quantity: 1, expiresOn: '2026-12-30' } as never);
  await repo.saveItem({ name: 'Milk', quantity: 1, expiresOn: '2026-12-27' } as never);
  await repo.saveItem({ name: 'Salt', quantity: 1 } as never);
  const eaten = await repo.saveItem({ name: 'Eggs', quantity: 1, expiresOn: '2026-12-26' } as never);
  await repo.remove(eaten);
  expect(await summarize(repo)).toEqual({ expiring: [{ name: 'Milk', date: '2026-12-27' }, { name: 'Yogurt', date: '2026-12-30' }] });
});
