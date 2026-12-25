import { describe, expect, it } from 'vitest';
import { readToday, saveToday, todayKey } from '../shared/today';
import { todayCards, type Summaries } from '../src/today';

const NOW = new Date(2026, 11, 25, 9, 0);
const cards = (data: Summaries) => todayCards(data, NOW).map((c) => [c.title, c.detail]);
const ledger = (bills: Array<[string, number, string]>, toCategorize = 0) => ({ toCategorize, bills: bills.map(([name, amount, date]) => ({ name, amount, date })) });

describe('Today cards', () => {
  it('says nothing when there is nothing to say', () => {
    expect(cards({})).toEqual([]);
    expect(cards({ ledger: ledger([]), torque: { services: [{ name: 'Oil', status: 'ok', date: '2027-06-01' }] }, lift: {}, french: { due: { '2026-12-26': 9 } }, pantry: { expiring: [{ name: 'Rice', date: '2027-03-01' }] } })).toEqual([]);
  });

  it('names the next bill within a week, and never one that has passed', () => {
    expect(cards({ ledger: ledger([['Gym', 40, '2026-12-20'], ['Phone', 60.5, '2026-12-26'], ['Rent', 1500, '2027-01-01'], ['Car', 300, '2027-01-02']]) }))
      .toEqual([['Due tomorrow: Phone', '$60.50, then Rent']]);
    expect(cards({ ledger: ledger([['Rent', 1500, '2027-01-01']]) })).toEqual([['Due on Jan 1: Rent', '$1,500']]);
    expect(cards({ ledger: ledger([['Rent', 1500, '2026-12-28']]) })).toEqual([['Due on Monday: Rent', '$1,500']]);
  });

  it('counts transactions to categorize', () => {
    expect(cards({ ledger: ledger([], 1) })[0]![0]).toBe('1 transaction to categorize');
    expect(todayCards({ ledger: ledger([], 41) }, NOW)[0]).toMatchObject({ title: '41 transactions to categorize', link: '#/budget/categorize' });
  });

  it('puts overdue car services before ones due this month', () => {
    const later = { name: 'Tires', status: 'ok' as const, date: '2027-01-12' };
    expect(cards({ torque: { services: [later] } })).toEqual([['Due soon: Tires', 'Around Jan 12']]);
    expect(cards({ torque: { services: [later, { name: 'Oil', status: 'overdue' }] } })).toEqual([['Overdue: Oil', 'Car service']]);
    expect(cards({ torque: { services: [{ name: 'Oil', status: 'overdue' }, { name: 'Brakes', status: 'overdue' }] } })).toEqual([['2 car services are overdue', 'Oil and Brakes']]);
  });

  it('separates expired food from food expiring this week', () => {
    expect(cards({ pantry: { expiring: [{ name: 'Milk', date: '2026-12-23' }, { name: 'Eggs', date: '2026-12-25' }] } }))
      .toEqual([['Expired: Milk', 'Check it, then remove it from Pantry'], ['Expires today: Eggs', 'Use it soon']]);
    expect(cards({ pantry: { expiring: ['A', 'B', 'C', 'D'].map((name) => ({ name, date: '2026-12-30' })) } })).toEqual([['4 foods expire within a week', 'A, B and 2 more']]);
  });

  it('offers the next workout, unless today is done or one is under way', () => {
    const next = { name: 'Push', exercises: 6, sets: 1 };
    expect(cards({ lift: { next, lastDay: '2026-12-24' } })).toEqual([['Next workout: Push', '6 exercises, 1 set']]);
    expect(cards({ lift: { next, lastDay: '2026-12-25' } })).toEqual([]);
    expect(cards({ lift: { next, active: 'Pull' } })[0]![0]).toBe('Pull is in progress');
  });

  it('adds up French reviews due by today', () => {
    expect(cards({ french: { due: { '2026-12-20': 4, '2026-12-25': 3, '2026-12-26': 50 } } })[0]![0]).toBe('7 French reviews due');
  });

  it('puts urgent cards first', () => {
    const titles = cards({ ledger: ledger([['Rent', 1500, '2026-12-30']], 2), pantry: { expiring: [{ name: 'Milk', date: '2026-12-01' }] } }).map(([t]) => t);
    expect(titles[0]).toBe('Expired: Milk');
  });
});

describe('saved summaries', () => {
  it('come back as saved, and are ignored when damaged or from another version', () => {
    saveToday('french', { due: { '2026-12-25': 1 } });
    expect(readToday('french')).toEqual({ due: { '2026-12-25': 1 } });
    localStorage.setItem(todayKey('french'), JSON.stringify({ version: 99, data: {} }));
    expect(readToday('french')).toBeNull();
    localStorage.setItem(todayKey('french'), '{');
    expect(readToday('french')).toBeNull();
  });
});
