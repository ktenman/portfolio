import { formatCurrencyChange } from '../utils/formatters'
import { SEPARATOR } from './daily-profit-calendar'
import {
  formatPeriodChange,
  formatPeriodPercent,
  inHistory,
  type ObservedPeriod,
  type PeriodProfit,
  type PeriodTotal,
} from './period-profit'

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

const withoutResult = (
  year: string,
  slots: PeriodSlot[],
  note: string,
  reason = note.toLowerCase()
): PeriodYear => ({
  year,
  slots,
  percent: null,
  text: '—',
  note,
  name: `${year}, ${reason}`,
})

const absenceOf = ({ periods }: PeriodProfit, year: string): string =>
  year > periods[periods.length - 1].row.date.slice(0, 4)
    ? 'no daily summary yet'
    : 'no daily summary'

const resultOf = (
  year: string,
  slots: PeriodSlot[],
  { change, percent, coverage }: PeriodTotal
): PeriodYear => ({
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
})

const yearOf = (model: PeriodProfit, index: PeriodIndex, year: string): PeriodYear => {
  const slots = model.unit.yearKeys(year).map(key => slotOf(model, index, key))
  const calendar = model.years.get(year)
  if (!calendar) return withoutResult(year, slots, '', absenceOf(model, year))
  if (!calendar.isSingle && model.unit.name !== 'year')
    return withoutResult(year, slots, UNAVAILABLE)
  return resultOf(year, slots, calendar)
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
