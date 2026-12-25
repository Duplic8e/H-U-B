import { describe, expect, it } from 'vitest'
import { readToday } from '../../../../shared/today'
import { useRecurringStore } from '../store/useRecurringStore'
import { saveSummary, summarize } from './hubToday'

const expense = (id: string, date: string, amount: number, description: string) => ({ id, date, amount, description, type: 'expense' as const })
const bill = (name: string, amount: number, dueDay: number) => ({ id: name, name, amount, cadence: 'monthly' as const, dueDay })

describe('summary for the Hub', () => {
  it('lists unpaid bills for this month and the next, soonest first', () => {
    const { bills } = summarize({
      transactions: { t: expense('t', '2026-12-01', 1500, 'Rent') } as never,
      plannedBills: [bill('Phone', 60, 28), bill('Rent', 1500, 1)] as never,
      pendingTransactions: {},
    }, new Date(2026, 11, 20))
    expect(bills).toEqual([
      { name: 'Phone', amount: 60, date: '2026-12-28' },
      { name: 'Rent', amount: 1500, date: '2027-01-01' },
      { name: 'Phone', amount: 60, date: '2027-01-28' },
    ])
  })

  it('counts only the rows the Categorize page would show', () => {
    const { toCategorize } = summarize({
      transactions: {}, plannedBills: [],
      pendingTransactions: { a: expense('a', '2026-12-01', 5, 'Coffee'), b: { ...expense('b', '2026-12-01', 5, 'Coffee'), flag: 'card-payment' } } as never,
    })
    expect(toCategorize).toBe(1)
  })

  it('never saves sample data', () => {
    localStorage.clear()
    useRecurringStore.setState({ plannedBills: [bill('Phone', 60, 28)] as never })
    localStorage.setItem('ledger-demo-mode', 'on')
    saveSummary()
    expect(readToday('ledger')).toBeNull()
    localStorage.removeItem('ledger-demo-mode')
    saveSummary()
    expect(readToday('ledger')?.bills[0]?.name).toBe('Phone')
  })
})
