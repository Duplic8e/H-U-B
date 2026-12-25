import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import { localDay } from '../../../shared/today';
import { LiftDB } from '../src/data/db';
import { createRepo } from '../src/data/repo';
import { summarize } from '../src/today';

it('tells the Hub the next workout, the one in progress and the last day trained', async () => {
  const now = new Date(2026, 10, 1, 10);
  const repo = createRepo(new LiftDB('lift-today'), () => now);
  expect(await summarize(repo)).toEqual({});

  await repo.saveRoutine({ name: 'Push', items: [{ exerciseId: 'ex-bench', sets: 4, repsMin: 5, repsMax: 8 }, { exerciseId: 'ex-ohp', sets: 3, repsMin: 5, repsMax: 8 }] } as never);
  await repo.saveRoutine({ name: 'Pull', items: [{ exerciseId: 'ex-row', sets: 3, repsMin: 5, repsMax: 8 }] } as never);
  expect(await summarize(repo)).toEqual({ next: { name: 'Push', exercises: 2, sets: 7 } });

  const id = await repo.startWorkout((await repo.listRoutines())[0]!.id);
  expect((await summarize(repo)).active).toBe('Push');
  await repo.updateSet((await repo.workoutSets(id))[0]!.id, { weightKg: 60, reps: 5, done: true });
  await repo.finishWorkout(id);
  expect(await summarize(repo)).toEqual({ next: { name: 'Pull', exercises: 1, sets: 3 }, lastDay: localDay(now) });
});
