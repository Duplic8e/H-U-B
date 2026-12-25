import { saveToday, type TodayData } from '../../../../shared/today'
import { useBudgetStore } from '../store/useBudgetStore'
import { useRecurringStore } from '../store/useRecurringStore'
import { useTriageStore } from '../store/useTriageStore'
import type { Transaction } from '../types/budget'
import type { TriageTransaction } from '../types/triage'
import type { PlannedBill } from './budget/cashPlan'
import { isQueueRow } from './budget/categorizeQueue'
import { unpaidBillsThisMonth } from './budget/cashPlan'
import { monthKeyOf, shiftMonthKey } from './budget/period'
import { isDemoActive } from './demoData'

/** What the Hub's Today screen shows for Ledger: rows to categorize, and this month's and next month's unpaid bills. */
export function summarize(
  data: { transactions: Record<string, Transaction>; plannedBills: PlannedBill[]; pendingTransactions: Record<string, TriageTransaction> },
  now = new Date(),
): TodayData['ledger'] {
  const month = monthKeyOf(now)
  return {
    toCategorize: Object.values(data.pendingTransactions).filter(isQueueRow).length,
    bills: [month, shiftMonthKey(month, 1)]
      .flatMap((m) => unpaidBillsThisMonth(data.plannedBills, data.transactions, m))
      .map((b) => ({ name: b.description, amount: b.amount, date: b.expectedDate }))
      .sort((a, b) => a.date.localeCompare(b.date)),
  }
}

const stores = [useBudgetStore, useRecurringStore, useTriageStore]

export function saveSummary(): void {
  if (isDemoActive()) return
  const { transactions } = useBudgetStore.getState()
  const { plannedBills } = useRecurringStore.getState()
  const { pendingTransactions } = useTriageStore.getState()
  saveToday('ledger', summarize({ transactions, plannedBills, pendingTransactions }))
}

export async function reloadStores(): Promise<void> {
  await Promise.all(stores.map((store) => store.persist.rehydrate()))
}

const SETTLE_MS = 500

/** Saves the summary now and shortly after every change, for as long as the app is open. */
export function keepToday(): void {
  let timer: number | undefined
  const later = () => {
    window.clearTimeout(timer)
    timer = window.setTimeout(saveSummary, SETTLE_MS)
  }
  saveSummary()
  for (const store of stores) store.subscribe(later)
  // Going back to the Hub must not outrun the timer.
  window.addEventListener('pagehide', saveSummary)
}
