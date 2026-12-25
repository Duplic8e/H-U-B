import { expect, it } from 'vitest';
import { computeDue } from '../src/engine/due';
import { summarize } from '../src/today';
import { input, reading, record } from './helpers';

it('tells the Hub each service and when it comes due, leaving out inspections and items with no history', () => {
  expect(summarize(null)).toEqual({ services: [] });
  const { services } = summarize(computeDue(input({
    today: '2026-06-01',
    records: [record('2024-01-01', 10_000, ['oil', 'brakes'])],
    readings: [reading('2024-01-01', 10_000), reading('2026-05-20', 30_000)],
  })));
  expect(services.map((s) => s.name)).toEqual(['Engine oil and filter']);
  expect(services[0]!.status).toBe('overdue');
});
