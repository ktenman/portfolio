import type { PortfolioSummaryDto } from '../models/generated/domain-models'
import {
  count,
  formatCurrencyChange,
  formatPercentChange,
  formatSignedPercent,
  getGainLossClass,
} from '../utils/formatters'
import { addDays, formatDayMonth } from '../utils/iso-dates'
import { countOf, stepFor, type ChangeStep } from './change-steps'
import { closingTexts, extremeOf, rankText, roundToCents } from './daily-profit-calendar'
import { coverageOf, noteOf } from './period-profit-notes'
import { dayReturn, mergeSummariesByDate } from './summary-aggregator'

export interface PeriodUnit {
  name: 'month' | 'week' | 'year'
  steps: number[]
  keyOf: (date: string) => string
  firstDay: (key: string) => string
  lastDay: (key: string) => string
  move: (key: string, count: number) => string
  shiftYears: (key: string, years: number) => string
  index: (key: string) => number
  label: (key: string) => string
  title: (key: string) => string
  span: (firstMonth: string, lastMonth: string) => string
  yearKeys: (year: string) => string[]
  rankGroup: (period: { key: string; isOpen: boolean }) => string | null
  openCoverage: (closing: string) => string
}

export interface ObservedPeriod {
  kind: 'observed'
  key: string
  row: PortfolioSummaryDto
  opening: PortfolioSummaryDto
  change: number
  percent: number | null
  step: ChangeStep
  isSingle: boolean
  isOpen: boolean
  label: string
  title: string
  coverage: string
  name: string
  closing: string
  detail: string
  note: string
}

export type PeriodTotal = Pick<
  ObservedPeriod,
  'opening' | 'row' | 'change' | 'percent' | 'isSingle' | 'isOpen' | 'coverage'
>

export interface PeriodProfit {
  unit: PeriodUnit
  periods: ObservedPeriod[]
  span: string
  years: Map<string, PeriodTotal>
  up: number
  down: number
  flat: number
  excluded: string
  average: number | null
  best: ObservedPeriod | null
  worst: ObservedPeriod | null
}

export interface PeriodRows {
  key: string
  last: string
  opening: PortfolioSummaryDto
  rows: PortfolioSummaryDto[]
}

type PeriodFigures = Omit<ObservedPeriod, 'name' | 'closing' | 'detail'>

type RankPools = Map<string | null, PeriodFigures[]>

export const YEAR: Pick<PeriodUnit, 'keyOf' | 'firstDay' | 'lastDay' | 'openCoverage'> = {
  keyOf: date => date.slice(0, 4),
  firstDay: year => `${year}-01-01`,
  lastDay: year => `${year}-12-31`,
  openCoverage: closing => `to ${formatDayMonth(closing)}`,
}

const periodGroups = (
  rows: PortfolioSummaryDto[],
  unit: Pick<PeriodUnit, 'keyOf' | 'lastDay'>
): PeriodRows[] => {
  const groups: PeriodRows[] = []
  rows.slice(1).forEach((row, index) => {
    if (row.date > (groups[groups.length - 1]?.last ?? '')) {
      const key = unit.keyOf(row.date)
      groups.push({ key, last: unit.lastDay(key), opening: rows[index], rows: [] })
    }
    groups[groups.length - 1].rows.push(row)
  })
  return groups
}

const factorOf = (previous: PortfolioSummaryDto, row: PortfolioSummaryDto): number | null => {
  const diff = row.totalProfit - previous.totalProfit
  if (!Number.isFinite(diff) || !Number.isFinite(row.totalValue)) return null
  const change = roundToCents(diff)
  if (change === 0) return 1
  const ratio = dayReturn(previous, row, change)
  return ratio === null ? null : 1 + ratio
}

const productOf = (factors: (number | null)[]): number | null =>
  factors.reduce<number | null>(
    (product, factor) => (product === null || factor === null ? null : product * factor),
    1
  )

const percentOf = (factor: number | null): number | null =>
  factor === null ? null : 100 * (factor - 1)

const compoundFactor = (chain: PortfolioSummaryDto[]): number | null =>
  productOf(chain.slice(1).map((row, index) => factorOf(chain[index], row)))

const totalOf = (
  unit: Pick<PeriodUnit, 'firstDay' | 'lastDay' | 'openCoverage'>,
  { key, opening, rows }: PeriodRows,
  today: string
): PeriodTotal => {
  const row = rows[rows.length - 1]
  const isOpen = row.date === today
  return {
    opening,
    row,
    change: roundToCents(row.totalProfit - opening.totalProfit),
    percent: percentOf(compoundFactor([opening, ...rows])),
    isSingle: opening.date >= addDays(unit.firstDay(key), -1),
    isOpen,
    coverage: coverageOf(unit, key, key, opening.date, row.date, isOpen),
  }
}

const calendarYears = (rows: PortfolioSummaryDto[], today: string): Map<string, PeriodTotal> =>
  new Map(periodGroups(rows, YEAR).map(group => [group.key, totalOf(YEAR, group, today)]))

export const stepOf = (change: number, percent: number | null, steps: number[]): ChangeStep => {
  if (percent !== null) return stepFor(percent, steps, 1)
  if (change === 0) return 'flat'
  return change > 0 ? 'gain-1' : 'loss-1'
}

export const flatHint = (unit: PeriodUnit): string => `under ±${unit.steps[0]}%`

const figuresOf = (
  unit: PeriodUnit,
  group: PeriodRows,
  isLatest: boolean,
  today: string
): PeriodFigures => {
  const { key } = group
  const total = totalOf(unit, group, today)
  return {
    kind: 'observed',
    key,
    ...total,
    step: stepOf(total.change, total.percent, unit.steps),
    label: unit.label(key),
    title: unit.title(key),
    note: noteOf(unit, group, total.isSingle, isLatest, total.percent),
  }
}

const observedPeriod = (figures: PeriodFigures, rank: string): ObservedPeriod => {
  const { title, coverage, change, percent, row, isOpen } = figures
  const name = [
    title,
    coverage,
    formatCurrencyChange(change),
    formatPeriodChange(percent, 'percentage unavailable'),
    rank && `${rank}, ranked by euro profit`,
  ]
  return { ...figures, name: name.filter(Boolean).join(', '), ...closingTexts(row, rank, isOpen) }
}

const poolsOf = (unit: PeriodUnit, figures: PeriodFigures[]): RankPools => {
  const pools: RankPools = new Map(figures.map(period => [unit.rankGroup(period), []]))
  figures.forEach(period => pools.get(unit.rankGroup(period))!.push(period))
  return pools
}

const rankOf = (unit: PeriodUnit, pools: RankPools, period: PeriodFigures): string => {
  const group = unit.rankGroup(period)
  if (!period.isSingle || group === null) return ''
  const members = pools.get(group) ?? []
  const changes = members.filter(other => other.isSingle).map(other => other.change)
  const word = changes.length === members.length ? unit.name : `single ${unit.name}`
  const rank = rankText(period.change, changes, word)
  return rank && group ? `${rank} in ${group}` : rank
}

const excludedText = (excluded: number, name: string): string =>
  excluded ? `${count(excluded, name)} not counted, covering more than one ${name}` : ''

const averageOf = (singles: ObservedPeriod[]): number | null => {
  if (!singles.length) return null
  const total = singles.reduce(
    (sum, { row, opening }) => sum + row.totalProfit - opening.totalProfit,
    0
  )
  return roundToCents(total / singles.length)
}

const statisticsOf = (periods: ObservedPeriod[], name: string) => {
  const singles = periods.filter(period => period.isSingle)
  return {
    up: countOf(singles, 'gain'),
    down: countOf(singles, 'loss'),
    flat: countOf(singles, 'flat'),
    excluded: excludedText(periods.length - singles.length, name),
    average: averageOf(singles),
    best: extremeOf(singles, 1),
    worst: extremeOf(singles, -1),
  }
}

export const buildPeriodProfit = (
  summaries: PortfolioSummaryDto[],
  today: string,
  unit: PeriodUnit
): PeriodProfit | null => {
  const rows = mergeSummariesByDate(summaries)
  if (rows.length < 2) return null
  const groups = periodGroups(rows, unit)
  const figures = groups.map((group, index) =>
    figuresOf(unit, group, index === groups.length - 1, today)
  )
  const pools = poolsOf(unit, figures)
  const periods = figures.map(period => observedPeriod(period, rankOf(unit, pools, period)))
  const closingMonth = (period: ObservedPeriod) => period.row.date.slice(0, 7)
  return {
    unit,
    periods,
    span: unit.span(closingMonth(periods[0]), closingMonth(periods[periods.length - 1])),
    years: calendarYears(rows, today),
    ...statisticsOf(periods, unit.name),
  }
}

export const periodOn = (model: PeriodProfit, key: string): ObservedPeriod | undefined =>
  model.periods.find(period => period.key === key)

export const inHistory = ({ periods }: PeriodProfit, key: string): boolean =>
  key >= periods[0].key && key <= periods[periods.length - 1].key

export const movePeriod = (model: PeriodProfit, key: string, step: number): string | null => {
  const next = model.unit.move(key, step)
  if (!inHistory(model, next)) return null
  return periodOn(model, next) ? next : movePeriod(model, next, step)
}

export const samePeriodIn = (model: PeriodProfit, key: string, years: number): string | null => {
  const next = model.unit.shiftYears(key, years)
  if (!inHistory(model, next)) return null
  return periodOn(model, next) ? next : samePeriodIn(model, key, years + Math.sign(years))
}

export const extremePeriods = ({ unit, best, worst }: PeriodProfit) =>
  [
    { label: `Best ${unit.name}`, period: best },
    { label: `Worst ${unit.name}`, period: worst },
  ].flatMap(({ label, period }) => (period ? [{ label, period }] : []))

export const printed = (percent: number): number => Number(percent.toFixed(1))

export const formatPeriodPercent = (percent: number): string =>
  formatSignedPercent(printed(percent), 1)

export const formatPeriodChange = (percent: number | null, missing = '—'): string =>
  percent === null ? missing : formatPercentChange(percent, 1)

export const percentClass = (percent: number | null): string =>
  getGainLossClass(percent === null ? null : printed(percent))
