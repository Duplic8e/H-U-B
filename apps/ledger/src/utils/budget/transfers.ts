// Money moved between your own accounts, or paid to your own credit card. It
// is neither income nor spending: the same dollars leave one account and
// arrive in another, so counting both sides inflates every total.

import type { Transaction } from '../../types/budget'

/** Stands in for a category id in a categorization rule and in the category
 *  pickers. A rule with this value files its merchant as a transfer. */
export const TRANSFER = '__transfer__'

/** Wording banks use only for a move between the holder's own accounts or a
 *  payment received on their card. Deliberately narrow: an e-transfer goes to
 *  another person, so it is never matched here. */
const TRANSFER_TEXT = /\bINTERNET TRANSFER\b|\bPAYMENT\W+THANK YOU\b/i

/** A card payment can post a few days after it leaves the bank account. */
const MAX_DAYS_APART = 5

const DAY_MS = 86_400_000
const dayOf = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / DAY_MS

export interface TransferPair {
  out: Transaction
  in: Transaction
}

/** Filed transactions that are both sides of one transfer but still count as
 *  spending and income. A row is only offered when its other side was found:
 *  a payment to a card that was never imported may be the only record of that
 *  spending. `transfer: false` means the user already said it is not one. */
export function findTransferPairs(transactions: Record<string, Transaction>): TransferPair[] {
  const rows = Object.values(transactions).filter((t) =>
    t.transfer === undefined && t.amount > 0 && !t.shared && !t.reimbursement && !t.splits?.length && TRANSFER_TEXT.test(t.description))
  const arrivals = new Map<number, Transaction[]>()
  for (const t of rows) {
    if (t.type !== 'income') continue
    const cents = Math.round(t.amount * 100)
    arrivals.set(cents, [...(arrivals.get(cents) ?? []), t])
  }
  const pairs: TransferPair[] = []
  const departures = rows.filter((t) => t.type === 'expense').sort((a, b) => a.date.localeCompare(b.date))
  for (const out of departures) {
    const waiting = arrivals.get(Math.round(out.amount * 100)) ?? []
    let best = -1
    for (let i = 0; i < waiting.length; i++) {
      const apart = Math.abs(dayOf(waiting[i].date) - dayOf(out.date))
      if (apart <= MAX_DAYS_APART && (best < 0 || apart < Math.abs(dayOf(waiting[best].date) - dayOf(out.date)))) best = i
    }
    if (best >= 0) pairs.push({ out, in: waiting.splice(best, 1)[0] })
  }
  return pairs.sort((a, b) => b.out.date.localeCompare(a.out.date))
}
