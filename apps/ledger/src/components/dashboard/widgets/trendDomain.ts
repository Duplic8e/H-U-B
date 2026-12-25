import { formatMoney } from '../../planner/format'

export interface TrendAxis {
  domain: [number, number]
  ticks: number[]
  format: (value: number) => string
}

/** Round steps: 1, 2 or 5 times a power of ten, never under a dollar. */
function niceStep(rough: number): number {
  const power = 10 ** Math.floor(Math.log10(rough))
  const lead = rough / power
  return Math.max(1, (lead <= 1 ? 1 : lead <= 2 ? 2 : lead <= 5 ? 5 : 10) * power)
}

/** A brokerage-style axis: it covers the data rather than starting at zero, on round values, and its labels carry
 *  as many digits as it takes to tell one from the next. Null when the value has not moved by a dollar, because
 *  there is no trend to draw. */
export function trendAxis(values: number[]): TrendAxis | null {
  const min = Math.min(...values)
  const max = Math.max(...values)
  if (!(max - min >= 1)) return null
  const step = niceStep((max - min) / 3)
  const first = Math.floor(min / step)
  const last = Math.ceil(max / step)
  const ticks = Array.from({ length: last - first + 1 }, (_, i) => (first + i) * step)

  const largest = Math.max(Math.abs(ticks[0]), Math.abs(ticks[ticks.length - 1]))
  const [unit, suffix] = largest >= 1_000_000 ? [1_000_000, 'M'] : largest >= 1_000 ? [1_000, 'k'] : [1, '']
  const decimals = Math.max(0, -Math.floor(Math.log10(step / unit)))
  const format = (value: number) =>
    unit === 1 || decimals > 2 ? formatMoney(value) : value === 0 ? '$0' : `${value < 0 ? '-' : ''}$${(Math.abs(value) / unit).toFixed(decimals)}${suffix}`
  return { domain: [ticks[0], ticks[ticks.length - 1]], ticks, format }
}
