import { beforeEach, expect, it } from 'vitest';
import { APPS } from '../src/apps';
import { arrange, move, readLayout, saveLayout, toggleHidden } from '../src/layout';

const ids = (layout = readLayout()) => arrange(APPS, layout).map((a) => a.id);
beforeEach(() => localStorage.clear());

it('starts with every app, in the usual order', () => {
  expect(ids()).toEqual(APPS.map((a) => a.id));
  expect(readLayout().hidden).toEqual([]);
});

it('moves an app one place and stops at the ends', () => {
  saveLayout(move(APPS, readLayout(), 'lift', -1));
  expect(ids()).toEqual(['ledger', 'lift', 'torque', 'french', 'pantry', 'vault']);
  expect(ids(move(APPS, readLayout(), 'ledger', -1))).toEqual(ids());
  expect(ids(move(APPS, readLayout(), 'vault', 1))).toEqual(ids());
});

it('hides an app and shows it again', () => {
  saveLayout(toggleHidden(readLayout(), 'french'));
  expect(readLayout().hidden).toEqual(['french']);
  expect(toggleHidden(readLayout(), 'french').hidden).toEqual([]);
});

it('puts an app added later at the end, and survives a damaged entry', () => {
  expect(ids({ order: ['pantry', 'lift'], hidden: [] })).toEqual(['pantry', 'lift', 'ledger', 'torque', 'french', 'vault']);
  localStorage.setItem('hub-layout', '{"order":5,"hidden":[1,"lift"]}');
  expect(readLayout()).toEqual({ order: [], hidden: ['lift'] });
  localStorage.setItem('hub-layout', 'x');
  expect(ids()).toEqual(APPS.map((a) => a.id));
});
