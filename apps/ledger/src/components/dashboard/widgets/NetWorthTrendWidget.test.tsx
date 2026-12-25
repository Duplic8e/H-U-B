import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useAccountsStore } from '../../../store/useAccountsStore'
import { NetWorthTrendWidget } from './NetWorthTrendWidget'
import { trendAxis } from './trendDomain'

const labels = (values: number[]) => {
  const axis = trendAxis(values)!
  return axis.ticks.map(axis.format)
}

describe('trendAxis', () => {
  it('covers the data without starting at zero', () => {
    const { domain, ticks } = trendAxis([100_000, 110_000])!
    expect(domain).toEqual([100_000, 110_000])
    expect(ticks).toEqual([100_000, 105_000, 110_000])
  })

  it.each([
    [[-3910, -3890]],
    [[-4200, -3100]],
    [[100_000, 100_900]],
    [[315_000, 318_500]],
    [[1_210_000, 1_260_000]],
    [[-500, 500]],
    [[10, 12]],
  ])('never repeats a label for %j', (values) => {
    const all = labels(values)
    expect(all.length).toBeGreaterThan(1)
    expect(new Set(all).size).toBe(all.length)
  })

  it('has nothing to draw until the value moves', () => {
    expect(trendAxis([-3910.73, -3910.73, -3910.73])).toBeNull()
    expect(trendAxis([0, 0])).toBeNull()
  })
})

describe('NetWorthTrendWidget', () => {
  it('says so instead of drawing a flat line', () => {
    useAccountsStore.setState({ history: [{ date: '2026-11-01', value: -3910.73 }, { date: '2026-12-01', value: -3910.73 }] })
    render(<NetWorthTrendWidget />)
    expect(screen.getByText(/No change since 2026-11-01: -\$3,911/)).toBeInTheDocument()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit History' })).toBeInTheDocument()
  })
})
