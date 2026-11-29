import { describe, expect, it } from 'vitest';
import { pantryForChat } from '../src/ai/chatPrompt';
import type { Item } from '../src/data/types';

const item = (id: string, name: string, extra: Partial<Item> = {}): Item => ({ id, updatedAt: '', name, quantity: 1, ...extra });
const PANTRY = [
  item('1', 'Whole wheat bread', { expiresOn: '2026-11-30' }),
  item('2', 'Chicken thighs (frozen)', { quantity: 6, unit: 'pieces', category: 'protein' }),
  item('3', 'Nutella, 400 g', { brand: 'Ferrero', quantity: 2 }),
  item('4', 'Round toothpicks', { category: 'household' }),
  item('5', 'Ground beef', { quantity: 1, unit: 'packs', expiresOn: '2026-11-28', category: 'protein' }),
  item('6', '', { lookup: 'pending' }),
  item('7', 'Milk', { expiresOn: '2026-11-20' }),
];

describe('copying the pantry for another AI', () => {
  it('writes a request any chat AI can answer, grouped by category with amounts and dates', () => {
    const text = pantryForChat(PANTRY, '2026-11-29', { quick: true, request: 'something warm', appliances: ['Air fryer', 'Stove top'] });
    expect(text).toBe([
      'Suggest 3 different recipes I can make with what is in my pantry.',
      'What I feel like: something warm',
      'Each recipe should take 30 minutes or less.',
      'Mostly use what I have; at most 3 ingredients I would need to buy.',
      'My kitchen only has these appliances: Air fryer, Stove top (plus pots, pans and knives). Don\'t use any other appliance.',
      'For each recipe give: the name, total time, servings, the ingredients with amounts (mark anything I would need to buy), and short numbered steps.',
      '',
      'My pantry (2026-11-29):',
      'Dairy:',
      '- Milk: 1, past its use-by date',
      'Sweets:',
      '- Nutella, 400 g (Ferrero): 2',
      'Protein:',
      '- Ground beef: 1 pack, past its use-by date',
      '- Chicken thighs (frozen): 6 pieces',
      'Carbs:',
      '- Whole wheat bread: 1, use within 1 day',
    ].join('\n'));
  });
  it('leaves out household items, unnamed items and anything used up', () => {
    const text = pantryForChat([...PANTRY, item('8', 'Rice', { quantity: 0 })], '2026-11-29');
    expect(text).not.toMatch(/toothpicks|Rice|Looking up/);
    expect(pantryForChat([], '2026-11-29')).toContain('(empty)');
    expect(pantryForChat(PANTRY, '2026-11-29', { onlyHave: true })).toContain('Use only what is in my pantry');
  });
});
