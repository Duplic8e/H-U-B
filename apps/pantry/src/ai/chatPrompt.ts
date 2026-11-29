import type { SuggestOptions } from './gemini';
import { CATEGORIES, categoryOf } from '../data/categories';
import { daysUntil } from '../data/expiry';
import { withUnit } from '../data/meat';
import type { Item } from '../data/types';

/** A request for recipes, written for pasting into any chat AI (ChatGPT, Claude, Gemini…): what is
 *  in the pantry grouped by category, with amounts and use-by dates, plus the cook's preferences. */
export function pantryForChat(items: Item[], today: string, o: SuggestOptions = {}): string {
  const usable = items.filter((i) => i.quantity > 0 && !i.deletedAt && i.name.trim());
  const when = (date?: string) => {
    if (!date) return '';
    const d = daysUntil(date, today);
    return d < 0 ? ', past its use-by date' : d === 0 ? ', use today' : d <= 7 ? `, use within ${d} day${d === 1 ? '' : 's'}` : '';
  };
  const line = (i: Item) => `- ${i.name}${i.brand ? ` (${i.brand})` : ''}: ${i.unit ? withUnit(i.quantity, i.unit) : `${i.quantity}`}${when(i.expiresOn)}`;
  const groups = CATEGORIES
    .map((c) => ({ label: c.label, rows: usable.filter((i) => categoryOf(i) === c.id).sort((a, b) => (a.expiresOn ?? '9999').localeCompare(b.expiresOn ?? '9999') || a.name.localeCompare(b.name)) }))
    .filter((g) => g.rows.length && g.label !== 'Household' && g.label !== 'Pet food');

  const wishes = [
    o.request?.trim() && `What I feel like: ${o.request.trim()}`,
    o.quick && 'Each recipe should take 30 minutes or less.',
    o.highProtein && 'High in protein, please.',
    o.useExpiring && 'Use up what expires soonest first.',
    o.onlyHave ? 'Use only what is in my pantry, plus water, salt, pepper and cooking oil.' : 'Mostly use what I have; at most 3 ingredients I would need to buy.',
    o.appliances?.length && `My kitchen only has these appliances: ${o.appliances.join(', ')} (plus pots, pans and knives). Don't use any other appliance.`,
  ].filter(Boolean);

  return [
    'Suggest 3 different recipes I can make with what is in my pantry.',
    ...wishes,
    'For each recipe give: the name, total time, servings, the ingredients with amounts (mark anything I would need to buy), and short numbered steps.',
    '',
    `My pantry (${today}):`,
    ...(groups.length ? groups.flatMap((g) => [`${g.label}:`, ...g.rows.map(line)]) : ['(empty)']),
  ].join('\n');
}

/** Copies text to the clipboard. Returns false when the browser refuses, so the text can be shown instead. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* fall through to the older way */ }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}
