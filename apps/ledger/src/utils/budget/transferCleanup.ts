import { useBudgetStore } from '../../store/useBudgetStore'
import { useTriageStore } from '../../store/useTriageStore'
import { useUndoStore } from '../../store/useUndoStore'
import { merchantKey } from './merchant'
import { TRANSFER, type TransferPair } from './transfers'

/** Applies `transfer` to both sides of every pair and offers one undo that
 *  puts back the rows and the rules exactly as they were. */
function apply(pairs: TransferPair[], transfer: boolean, label: string): void {
  const rows = pairs.flatMap((p) => [p.out, p.in])
  const rulesBefore = useTriageStore.getState().categoryRules
  useBudgetStore.getState().setTransactionsTransfer(rows.map((t) => t.id), transfer)
  if (transfer) {
    // Whatever these were learned as before, the next import files them as transfers.
    const learned = Object.fromEntries(rows.map((t) => [merchantKey(t.description), TRANSFER]))
    useTriageStore.setState((state) => ({ categoryRules: { ...state.categoryRules, ...learned } }))
  }
  useUndoStore.getState().offerUndo(label, () => {
    useBudgetStore.setState((state) => {
      const transactions = { ...state.transactions }
      for (const t of rows) if (transactions[t.id]) transactions[t.id] = t
      return { transactions }
    })
    if (transfer) useTriageStore.setState({ categoryRules: rulesBefore })
  })
}

/** Stops counting these pairs as income and spending. */
export function markPairsAsTransfers(pairs: TransferPair[]): void {
  const n = pairs.length * 2
  apply(pairs, true, `Marked ${n.toLocaleString()} as transfers`)
}

/** Keeps counting these pairs, and stops suggesting them. */
export function keepPairsAsTheyAre(pairs: TransferPair[]): void {
  const n = pairs.length * 2
  apply(pairs, false, `Kept counting ${n.toLocaleString()}`)
}
