import React from 'react'
import { Sheet } from '../ui/Sheet'
import { formatMoneyWithCents } from '../planner/format'
import { useBudgetStore } from '../../store/useBudgetStore'
import type { TransferPair } from '../../utils/budget/transfers'

const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })

/** Every pair the clean-up would change, with where each side is counted now. */
export const TransferCleanupSheet: React.FC<{
  open: boolean
  pairs: TransferPair[]
  onClose: () => void
  onMark: () => void
  onKeep: () => void
}> = ({ open, pairs, onClose, onMark, onKeep }) => {
  const categories = useBudgetStore((s) => s.categories)
  const nameOf = (id?: string) => (id && categories[id]?.name) || 'Uncategorized'
  return (
    <Sheet open={open} onClose={onClose} desktop="modal" ariaLabel="Transfers" title="Transfers" panelClassName="w-full max-w-md">
      <div className="p-4 flex flex-col gap-4">
        <p className="text-[15px] text-text-secondary">
          Each of these left one of your accounts and arrived in another. As transfers they stay in your list but count as neither income nor spending.
        </p>
        <ul className="themed-card divide-y divide-border px-4" aria-label="Transfers found">
          {pairs.map((p) => (
            <li key={p.out.id} className="py-3 flex items-start justify-between gap-3">
              <span className="min-w-0">
                <span className="block text-[15px] font-medium">{shortDate(p.out.date)}</span>
                <span className="block text-[13px] text-text-secondary break-words">Counted as {nameOf(p.out.categoryId)} and {nameOf(p.in.categoryId)}</span>
              </span>
              <span className="shrink-0 text-[15px] font-semibold tabular-nums">{formatMoneyWithCents(p.out.amount)}</span>
            </li>
          ))}
        </ul>
        <div className="sticky bottom-3 flex flex-col gap-2">
          <button type="button" onClick={onMark} className="min-h-[50px] rounded-xl bg-accent text-bg-primary text-[17px] font-semibold">Mark All as Transfers</button>
          <button type="button" onClick={onKeep} className="min-h-[44px] rounded-xl bg-bg-secondary border border-border text-accent text-[15px] font-semibold">Keep Counting Them</button>
        </div>
      </div>
    </Sheet>
  )
}
