import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import { FrenchDB, createRepo } from '../src/data/repo';
import { summarize } from '../src/today';

it('tells the Hub how many reviews come due each day, leaving out known words', async () => {
  const now = new Date(2026, 10, 12, 9);
  const repo = createRepo(new FrenchDB('french-today'), () => now);
  expect(await summarize(repo, now)).toEqual({ due: {} });
  await repo.answer('chat', 'easy'); // due again in 4 days
  await repo.answer('chien', 'easy');
  await repo.answer('pain', 'good'); // later today
  await repo.markKnown('eau');
  expect(await summarize(repo, now)).toEqual({ due: { '2026-11-16': 2, '2026-11-12': 1 } });
});
