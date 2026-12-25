import type { Category } from '../types/budget';
import { matchesRule } from './budget/merchant';
import { TRANSFER } from './budget/transfers';

/** Whether a learned rule files this description as a transfer. */
export function isTransferByRule(description: string, rules: Record<string, string>): boolean {
  return Object.entries(rules).some(([rule, target]) => target === TRANSFER && matchesRule(description, rule));
}

export function guessCategory(
  description: string, 
  categories: Record<string, Category>, 
  rules: Record<string, string>
): string | undefined {
  if (isTransferByRule(description, rules)) return undefined;
  for (const [rule, categoryId] of Object.entries(rules)) {
    if (matchesRule(description, rule)) {
      // Find if categoryId still exists in categories
      if (categories[categoryId]) {
        return categoryId;
      }
    }
  }

  return undefined;
}
