import { formatCurrencyChange } from '../utils/formatters'
import { addDays } from '../utils/iso-dates'
import { roundToCents, SEPARATOR } from './daily-profit-calendar'
import {
  formatPeriodChange,
  formatPeriodPercent,
  inHistory,
  percentOf,
  productOf,
  type ObservedPeriod,
  type PeriodProfit,
  type PeriodUnit,
} from './period-profit'
import { coverageOf } from './period-profit-notes'

interface MissingPeriod {
  kind: 'missing'
  key: string
  name: string
}

export type PeriodSlot = ObservedPeriod | MissingPeriod | null

export interface PeriodYear {
  year: string
  slots: PeriodSlot[]
  percent: number | null
  text: string
  note: string
  name: string
}

type PeriodIndex = Map<string, ObservedPeriod>

const UNAVAILABLE = 'Year result unavailable: missing year-end summary'

const slotOf = (model: PeriodProfit, index: PeriodIndex, key: string): PeriodSlot => {
  if (!inHistory(model, key)) return null
  return (
    index.get(key) ?? {
      kind: 'missing',
      key,
      name: `${model.unit.title(key)}, no daily summary`,
    }
  )
}

const isObserved = (slot: PeriodSlot): slot is ObservedPeriod => slot?.kind === 'observed'

const withoutResult = (year: string, slots: PeriodSlot[], note: string): PeriodYear => ({
  year,
  slots,
  percent: null,
  text: '—',
  note,
  name: `${year}, ${note.toLowerCase() || 'no daily summary'}`,
})

const resultOf = (
  unit: PeriodUnit,
  keys: string[],
  slots: PeriodSlot[],
  periods: ObservedPeriod[]
): PeriodYear => {
  const year = keys[0].slice(0, 4)
  const { opening } = periods[0]
  const { row, isOpen } = periods[periods.length - 1]
  const change = roundToCents(row.totalProfit - opening.totalProfit)
  const percent = percentOf(productOf(periods.map(period => period.factor)))
  const lastKey = keys[keys.length - 1]
  const coverage = coverageOf(unit, keys[0], lastKey, opening.date, row.date, isOpen)
  return {
    year,
    slots,
    percent,
    text: percent === null ? '—' : formatPeriodPercent(percent),
    note: percent === null ? 'Percentage unavailable' : '',
    name: [
      coverage ? `${year}, ${coverage}` : year,
      formatCurrencyChange(change),
      formatPeriodChange(percent, 'percentage unavailable'),
    ].join(', '),
  }
}

const yearOf = (model: PeriodProfit, index: PeriodIndex, year: string): PeriodYear => {
  const { unit } = model
  const keys = unit.yearKeys(year)
  const slots = keys.map(key => slotOf(model, index, key))
  const periods = slots.filter(isObserved)
  if (!periods.length) return withoutResult(year, slots, '')
  if (periods[0].opening.date < addDays(unit.firstDay(keys[0]), -1))
    return withoutResult(year, slots, UNAVAILABLE)
  return resultOf(unit, keys, slots, periods)
}

export const periodYears = (model: PeriodProfit): PeriodYear[] => {
  const index: PeriodIndex = new Map(model.periods.map(period => [period.key, period]))
  const first = Number(model.periods[0].key.slice(0, 4))
  const last = Number(model.periods[model.periods.length - 1].key.slice(0, 4))
  return Array.from({ length: last - first + 1 }, (_, offset) =>
    yearOf(model, index, String(last - offset))
  )
}

export const hasMissingPeriod = (years: PeriodYear[]): boolean =>
  years.some(({ slots }) => slots.some(slot => slot?.kind === 'missing'))

export const yearNotes = (years: PeriodYear[]): string[] =>
  years.flatMap(({ year, note }) => (note ? [`${year}${SEPARATOR}${note}`] : []))
