import { beforeEach, describe, expect, it } from 'vitest'
import { useBudgetStore } from '../../store/useBudgetStore'
import { useTriageStore } from '../../store/useTriageStore'
import { useUndoStore } from '../../store/useUndoStore'
import { incomeExpenseSeries } from '../../store/budgetSelectors'
import type { Transaction } from '../../types/budget'
import type { TriageTransaction } from '../../types/triage'
import { categoryMonthlyTotal } from './categoryStats'
import { forecastMonthEnd } from './cashFlowForecast'
import { detectRecurring } from './recurring'
import { findTransferPairs, TRANSFER } from './transfers'
import { keepPairsAsTheyAre, markPairsAsTransfers } from './transferCleanup'

const tx = (id: string, date: string, type: 'income' | 'expense', amount: number, description: string, extra: Partial<Transaction> = {}): Transaction =>
  ({ id, date, type, amount, description, categoryId: type === 'income' ? 'salary' : 'moves', ...extra })
const map = (...rows: Transaction[]) => Object.fromEntries(rows.map((t) => [t.id, t]))

const cardOut = tx('o1', '2026-10-20', 'expense', 3738.32, 'Internet Banking INTERNET TRANSFER 000000133950 TO CARD 4505********6765')
const cardIn = tx('i1', '2026-10-21', 'income', 3738.32, 'PAYMENT THANK YOU/PAIEMEN T MERCI')
const pay = tx('p', '2026-10-15', 'income', 2000, 'Electronic Funds Transfer PAY 1069 ACME')
const food = tx('f', '2026-10-16', 'expense', 50, 'LOBLAWS #1234 TORONTO, ON', { categoryId: 'groceries' })

const totals = () => incomeExpenseSeries(useBudgetStore.getState().transactions, 1, new Date('2026-10-28T12:00:00'))[0]

beforeEach(() => {
  useBudgetStore.setState({
    transactions: map(cardOut, cardIn, pay, food),
    categoryGroups: { in: { id: 'in', name: 'Income', kind: 'income' }, out: { id: 'out', name: 'Spending', kind: 'expense' } },
    categories: {
      salary: { id: 'salary', groupId: 'in', name: 'Salary', targetAmount: 0 },
      moves: { id: 'moves', groupId: 'out', name: 'Intra-bank transfer', targetAmount: 0 },
      groceries: { id: 'groceries', groupId: 'out', name: 'Groceries', targetAmount: 0 },
    },
  })
  useTriageStore.setState({ pendingTransactions: {}, importRecords: {}, importSources: {}, importDays: [], categoryRules: { 'internet transfer': 'moves', 'payment thank you': 'salary' }, exclusionRules: {} })
  useUndoStore.setState({ pending: null })
})

describe('findTransferPairs', () => {
  it('pairs a card payment with its arrival a day later', () => {
    expect(findTransferPairs(map(cardOut, cardIn, pay, food)).map((p) => [p.out.id, p.in.id])).toEqual([['o1', 'i1']])
  })

  it('leaves a payment alone when the other side was never imported', () => {
    expect(findTransferPairs(map(cardOut, pay))).toEqual([])
    expect(findTransferPairs(map(cardOut, { ...cardIn, date: '2026-10-26' }))).toEqual([])
  })

  it('never matches an e-transfer, an ordinary purchase, or two rows going the same way', () => {
    const sent = tx('a', '2026-10-01', 'expense', 20, 'Internet Banking E-TRANSFER 011 JANE DOE')
    const got = tx('b', '2026-10-01', 'income', 20, 'Internet Banking E-TRANSFER 012 JANE DOE')
    expect(findTransferPairs(map(sent, got))).toEqual([])
    expect(findTransferPairs(map(cardOut, { ...cardOut, id: 'o2' }))).toEqual([])
  })

  it('uses each arrival once, taking the nearest date', () => {
    const o2 = { ...cardOut, id: 'o2', date: '2026-10-18' }
    const i2 = { ...cardIn, id: 'i2', date: '2026-10-18' }
    const pairs = findTransferPairs(map(cardOut, cardIn, o2, i2, { ...cardOut, id: 'o3', date: '2026-10-22' }))
    expect(pairs.map((p) => [p.out.id, p.in.id])).toEqual([['o1', 'i1'], ['o2', 'i2']])
  })

  it('skips rows already marked, or marked as not a transfer', () => {
    expect(findTransferPairs(map({ ...cardOut, transfer: true }, cardIn))).toEqual([])
    expect(findTransferPairs(map({ ...cardOut, transfer: false }, cardIn))).toEqual([])
  })
})

describe('clean-up', () => {
  it('takes both sides out of the totals and keeps net the same', () => {
    expect(totals()).toMatchObject({ income: 5738.32, expense: 3788.32 })
    markPairsAsTransfers(findTransferPairs(useBudgetStore.getState().transactions))
    expect(totals()).toMatchObject({ income: 2000, expense: 50 })
    expect(categoryMonthlyTotal(useBudgetStore.getState().transactions, 'moves', '2026-10')).toBe(0)
    expect(forecastMonthEnd(useBudgetStore.getState().transactions, [], '2026-10', '2026-10-31').netSoFar).toBe(1950)
    expect(useTriageStore.getState().categoryRules).toEqual({ 'internet transfer': TRANSFER, 'payment thank you': TRANSFER })
  })

  it('undo restores every row and rule exactly', () => {
    const before = useBudgetStore.getState().transactions
    const rules = useTriageStore.getState().categoryRules
    markPairsAsTransfers(findTransferPairs(before))
    useUndoStore.getState().runUndo()
    expect(useBudgetStore.getState().transactions).toEqual(before)
    expect(useTriageStore.getState().categoryRules).toEqual(rules)
    expect(findTransferPairs(useBudgetStore.getState().transactions)).toHaveLength(1)
  })

  it('keeping them changes no total and stops the suggestion', () => {
    keepPairsAsTheyAre(findTransferPairs(useBudgetStore.getState().transactions))
    expect(totals()).toMatchObject({ income: 5738.32, expense: 3788.32 })
    expect(findTransferPairs(useBudgetStore.getState().transactions)).toEqual([])
  })

  it('choosing a category for a transfer counts it again', () => {
    markPairsAsTransfers(findTransferPairs(useBudgetStore.getState().transactions))
    useBudgetStore.getState().setTransactionsCategory(['o1'], 'groceries')
    expect(totals().expense).toBe(3788.32)
    expect(findTransferPairs(useBudgetStore.getState().transactions)).toEqual([])
  })
})

describe('later imports', () => {
  const waiting = (id: string, type: 'income' | 'expense', description: string, extra: Partial<TriageTransaction> = {}): TriageTransaction =>
    ({ id, date: '2026-11-23', amount: 992.86, type, description, flag: 'card-payment', ...extra })

  it('files set-aside rows as transfers and remembers them', () => {
    useTriageStore.setState({ pendingTransactions: { a: waiting('a', 'expense', cardOut.description), d: waiting('d', 'expense', cardOut.description, { duplicate: 'exact' }) } })
    expect(useTriageStore.getState().fileAsTransfers(['a'])).toEqual(['a'])
    expect(useBudgetStore.getState().transactions.a).toMatchObject({ transfer: true, type: 'expense' })

    useTriageStore.setState((s) => ({ pendingTransactions: { ...s.pendingTransactions, b: waiting('b', 'expense', 'Internet Banking INTERNET TRANSFER 0009 TO ACCOUNT 1') } }))
    expect(useTriageStore.getState().addRuleMatches()).toEqual(['b'])
    // A possible duplicate still waits for the user.
    expect(Object.keys(useTriageStore.getState().pendingTransactions)).toEqual(['d'])
  })

  it('still sets card payments aside when no transfer rule exists', () => {
    useTriageStore.setState({ pendingTransactions: { a: waiting('a', 'expense', cardOut.description) } })
    expect(useTriageStore.getState().addRuleMatches()).toEqual([])
  })
})

it('does not predict a transfer as a recurring charge', () => {
  const monthly = ['07', '08', '09'].map((m) => tx(m, `2026-${m}-01`, 'expense', 500, 'INTERNET TRANSFER 1', { transfer: true }))
  expect(detectRecurring(map(...monthly))).toEqual([])
})
