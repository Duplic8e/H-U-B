import { localDay, readToday, type TodayApp, type TodayData } from '../shared/today';
import { listOf } from './ui';

export type Summaries = { [A in TodayApp]?: TodayData[A] | null };

export interface TodayCard {
  app: TodayApp;
  title: string;
  detail: string;
  /** Where in the app the card leads, after `<hub>/<app>/`. */
  link: string;
  urgent?: boolean;
}

const BILL_DAYS = 7;
const FOOD_DAYS = 7;
const SERVICE_DAYS = 30;

export const readSummaries = (): Summaries => ({
  ledger: readToday('ledger'), torque: readToday('torque'), lift: readToday('lift'), french: readToday('french'), pantry: readToday('pantry'),
});

/** Whole days from today to a YYYY-MM-DD date. Negative is in the past. */
function daysUntil(date: string, now: Date): number {
  const [y, m, d] = date.split('-').map(Number);
  return Math.round((Date.UTC(y!, m! - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86_400_000);
}

const asDate = (date: string) => new Date(`${date}T12:00:00`);

/** "today", "tomorrow", "on Tuesday", then "on Jan 12". */
function when(date: string, now: Date): string {
  const days = daysUntil(date, now);
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  return `on ${asDate(date).toLocaleDateString('en', days > 1 && days < 7 ? { weekday: 'long' } : { month: 'short', day: 'numeric' })}`;
}

const money = (n: number) => `$${n.toLocaleString('en-CA', Number.isInteger(n) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const someNames = (names: string[]) => (names.length > 3 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : listOf(names));

function bills({ bills }: TodayData['ledger'], now: Date): TodayCard[] {
  const due = bills.filter((b) => { const d = daysUntil(b.date, now); return d >= 0 && d <= BILL_DAYS; });
  const [next, ...rest] = due;
  if (!next) return [];
  return [{
    app: 'ledger',
    title: `Due ${when(next.date, now)}: ${next.name}`,
    detail: rest.length ? `${money(next.amount)}, then ${someNames(rest.map((b) => b.name))}` : money(next.amount),
    link: '#/budget',
    urgent: daysUntil(next.date, now) <= 1,
  }];
}

function categorize({ toCategorize }: TodayData['ledger']): TodayCard[] {
  if (!toCategorize) return [];
  return [{ app: 'ledger', title: `${plural(toCategorize, 'transaction')} to categorize`, detail: 'From your last import', link: '#/budget/categorize' }];
}

function service({ services }: TodayData['torque'], now: Date): TodayCard[] {
  const overdue = services.filter((s) => s.status === 'overdue');
  if (overdue.length) {
    const names = overdue.map((s) => s.name);
    return [{ app: 'torque', title: names.length === 1 ? `Overdue: ${names[0]}` : `${names.length} car services are overdue`, detail: names.length === 1 ? 'Car service' : someNames(names), link: '', urgent: true }];
  }
  const next = services
    .filter((s) => s.status === 'soon' || (s.date !== undefined && daysUntil(s.date, now) <= SERVICE_DAYS))
    .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''))[0];
  if (!next) return [];
  const later = next.date && daysUntil(next.date, now) > 0;
  return [{ app: 'torque', title: `Due soon: ${next.name}`, detail: later ? `Around ${asDate(next.date!).toLocaleDateString('en', { month: 'short', day: 'numeric' })}` : 'Car service', link: '' }];
}

function food({ expiring }: TodayData['pantry'], now: Date): TodayCard[] {
  const expired = expiring.filter((i) => daysUntil(i.date, now) < 0);
  const soon = expiring.filter((i) => { const d = daysUntil(i.date, now); return d >= 0 && d <= FOOD_DAYS; });
  const cards: TodayCard[] = [];
  if (expired.length) {
    const names = expired.map((i) => i.name);
    cards.push({ app: 'pantry', title: names.length === 1 ? `Expired: ${names[0]}` : `${names.length} foods have expired`, detail: names.length === 1 ? 'Check it, then remove it from Pantry' : someNames(names), link: '', urgent: true });
  }
  if (soon.length === 1) cards.push({ app: 'pantry', title: `Expires ${when(soon[0]!.date, now)}: ${soon[0]!.name}`, detail: 'Use it soon', link: '' });
  else if (soon.length) cards.push({ app: 'pantry', title: `${soon.length} foods expire within a week`, detail: someNames(soon.map((i) => i.name)), link: '' });
  return cards;
}

function workout({ active, next, lastDay }: TodayData['lift'], now: Date): TodayCard[] {
  if (active) return [{ app: 'lift', title: `${active} is in progress`, detail: 'Go back to your workout', link: '#/workout', urgent: true }];
  if (!next || lastDay === localDay(now)) return [];
  return [{ app: 'lift', title: `Next workout: ${next.name}`, detail: `${plural(next.exercises, 'exercise')}, ${plural(next.sets, 'set')}`, link: '' }];
}

function reviews({ due }: TodayData['french'], now: Date): TodayCard[] {
  const today = localDay(now);
  const count = Object.entries(due).reduce((n, [day, cards]) => (day <= today ? n + cards : n), 0);
  return count ? [{ app: 'french', title: `${plural(count, 'French review')} due`, detail: 'Words ready to practise again', link: '' }] : [];
}

/** The cards for today: only what there is something to say about, urgent ones first. */
export function todayCards(data: Summaries, now: Date): TodayCard[] {
  const cards = [
    ...(data.ledger ? bills(data.ledger, now) : []),
    ...(data.torque ? service(data.torque, now) : []),
    ...(data.pantry ? food(data.pantry, now) : []),
    ...(data.lift ? workout(data.lift, now) : []),
    ...(data.french ? reviews(data.french, now) : []),
    ...(data.ledger ? categorize(data.ledger) : []),
  ];
  return [...cards.filter((c) => c.urgent), ...cards.filter((c) => !c.urgent)];
}
