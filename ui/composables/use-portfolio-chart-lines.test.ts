import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CHART_LINES, useChartLines } from './use-portfolio-chart'
import { STORAGE_KEYS } from '../constants'

vi.mock('../services/api', () => ({ preferencesService: { saveSetting: vi.fn() } }))

describe('useChartLines', () => {
  const hide = (...keys: string[]) =>
    localStorage.setItem(STORAGE_KEYS.SUMMARY_CHART_HIDDEN, JSON.stringify(keys))

  const shownLines = ({ isShown }: ReturnType<typeof useChartLines>) =>
    CHART_LINES.map(line => line.key).filter(isShown)

  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('should start with the total value and what was earned', () => {
    expect(shownLines(useChartLines())).toEqual(['totalValue', 'earned'])
  })

  it('should not take the empty list an earlier version stored by itself for a choice', () => {
    localStorage.setItem('portfolio_summary_chart_hidden', '[]')

    expect(shownLines(useChartLines())).toEqual(['totalValue', 'earned'])
  })

  it('should keep every line a saved choice leaves on', () => {
    hide()

    expect(shownLines(useChartLines())).toEqual([
      'totalValue',
      'earned',
      'totalProfit',
      'xirrAnnualReturn',
      'earningsPerMonth',
    ])
  })

  it.each([
    ['switch a shown line off', 'earned', ['totalValue']],
    ['switch a hidden line on', 'totalProfit', ['totalValue', 'earned', 'totalProfit']],
    ['hide earned with the total value it is measured against', 'totalValue', []],
  ])('should %s', (_, key, shown) => {
    const lines = useChartLines()
    lines.toggle(key)

    expect(shownLines(lines)).toEqual(shown)
  })

  it('should bring the total value back with earned', () => {
    hide('totalValue', 'earned', 'totalProfit', 'xirrAnnualReturn', 'earningsPerMonth')
    const lines = useChartLines()
    lines.toggle('earned')

    expect(shownLines(lines)).toEqual(['totalValue', 'earned'])
  })

  it('should always show the total value on a phone', () => {
    hide('totalValue', 'totalProfit', 'xirrAnnualReturn', 'earningsPerMonth')
    vi.stubGlobal('matchMedia', () => Object.assign(new EventTarget(), { matches: true }))

    expect(shownLines(useChartLines())).toEqual(['totalValue', 'earned'])
  })

  it('should switch a line for every chart that shows it', () => {
    const chart = useChartLines()
    useChartLines().toggle('earned')

    expect(chart.isShown('earned')).toBe(false)
  })
})
