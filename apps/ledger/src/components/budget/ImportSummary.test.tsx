import { fireEvent, render, screen, within } from '@testing-library/react'
import { ImportSummary } from './ImportSummary'
import { useTriageStore } from '../../store/useTriageStore'
import { useUndoStore } from '../../store/useUndoStore'

const initial = useTriageStore.getState()

const rec = (id: string, description: string, decision: 'accepted' | 'ignored' | 'pending' | 'duplicate') => ({
  id, sourceId: 'src', original: { id, date: '2026-10-01', amount: 10, description, type: 'expense' as const }, decision,
})

const seed = (changedDays: { sourceId: string; date: string; missingCount: number; signature: string; recordIds: string[] }[] = []) =>
  useTriageStore.setState({
    importSources: { src: { id: 'src', name: 'CIBC card 1471' } } as never,
    importRecords: {
      s1: rec('s1', 'TIM HORTONS', 'accepted'),
      s2: rec('s2', 'SHELL', 'ignored'),
      x1: rec('x1', 'E-TRANSFER SENT', 'ignored'),
    } as never,
    lastImport: { addedIds: ['a', 'b', 'c', 'x1'], skippedIds: ['s1', 's2'], excludedIds: ['x1'], changedDays } as never,
  })

beforeEach(() => useTriageStore.setState(initial, true))

it('renders nothing without an import report', () => {
  const { container } = render(<ImportSummary />)
  expect(container).toBeEmptyDOMElement()
})

it('says what happened on one line', () => {
  seed()
  render(<ImportSummary />)
  expect(screen.getByRole('status')).toHaveTextContent('Last import: 3 new · 2 skipped · 1 excluded')
  expect(screen.queryByText(/Nothing was deleted/)).not.toBeInTheDocument()
})

it('opens the skipped list and restores an ignored row', () => {
  seed()
  render(<ImportSummary />)
  fireEvent.click(screen.getByRole('button', { name: /skipped/ }))
  const sheet = screen.getByRole('dialog', { name: 'Skipped' })
  expect(within(sheet).getByText(/TIM HORTONS/)).toBeInTheDocument()
  expect(within(sheet).queryByRole('button', { name: 'What does this mean?' })).not.toBeInTheDocument()
  fireEvent.click(within(sheet).getByRole('button', { name: 'Review again' }))
  expect(useTriageStore.getState().importRecords.s2.decision).toBe('pending')
})

it('explains missing charges behind an info button', () => {
  seed([{ sourceId: 'src', date: '2026-10-03', missingCount: 2, signature: 'x', recordIds: [] }])
  render(<ImportSummary />)
  fireEvent.click(screen.getByRole('button', { name: /skipped/ }))
  expect(screen.queryByText(/does not have/)).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'What does this mean?' }))
  expect(screen.getByText(/included 2 charges dated 2026-10-03/)).toBeInTheDocument()
  expect(screen.getByText(/Nothing was deleted/)).toBeInTheDocument()
})

it('lists excluded rows and hands off to Excluded Imports', () => {
  seed()
  const onViewExcluded = vi.fn()
  render(<ImportSummary onViewExcluded={onViewExcluded} />)
  fireEvent.click(screen.getByRole('button', { name: /excluded/ }))
  expect(screen.getByText(/E-TRANSFER SENT/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Manage Excluded Imports' }))
  expect(onViewExcluded).toHaveBeenCalledTimes(1)
})

it('leaves out outcomes that did not happen', () => {
  const report = { addedIds: ['a', 'b'], autoAddedIds: ['b'], skippedIds: [], excludedIds: [], changedDays: [] }
  useTriageStore.setState({ lastImport: report })
  const { rerender } = render(<ImportSummary />)
  expect(screen.getByRole('status')).toHaveTextContent(/^Last import: 1 new · 1 filed automatically$/)
  useTriageStore.setState({ lastImport: { ...report, addedIds: [], autoAddedIds: [] } })
  rerender(<ImportSummary />)
  expect(screen.getByRole('status')).toHaveTextContent(/^Last import: nothing new$/)
})

it('goes away when dismissed', () => {
  seed()
  const { container } = render(<ImportSummary />)
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss import summary' }))
  expect(container).toBeEmptyDOMElement()
  expect(useTriageStore.getState().lastImport).toBeNull()
})

it('undoes a restored row without retaining a new inclusion override', () => {
  const store = useTriageStore.getState(), sourceId = store.createImportSource('Card A')
  const row = { id: 'a', date: '2026-06-10', amount: 5, description: 'Coffee', type: 'expense' as const }
  store.importTransactions([row], sourceId)
  store.rejectTransaction('a')
  store.importTransactions([{ ...row, id: 'new' }], sourceId)
  const original = useTriageStore.getState().importRecords.a
  render(<ImportSummary />)
  fireEvent.click(screen.getByRole('button', { name: /skipped/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Review again' }))
  useUndoStore.getState().runUndo()
  expect(useTriageStore.getState().importRecords.a).toEqual(original)
  expect(useTriageStore.getState().pendingTransactions.a).toBeUndefined()
})
