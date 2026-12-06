import type { PortfolioSummaryDto } from '../models/generated/domain-models'
import { count } from '../utils/formatters'
import { addDays, daysBetween, formatDayMonth } from '../utils/iso-dates'
import { gapText, SEPARATOR } from './daily-profit-calendar'
import type { PeriodRows, PeriodUnit } from './period-profit'

type CoverageUnit = Pick<PeriodUnit, 'firstDay' | 'lastDay' | 'openCoverage'>

const dateText = (date: string, key: string): string =>
  formatDayMonth(date) + (date.startsWith(key.slice(0, 4)) ? '' : ` ${date.slice(0, 4)}`)

const closingCoverage = (unit: CoverageUnit, lastKey: string, closing: string, isOpen: boolean) => {
  if (isOpen) return unit.openCoverage(closing)
  return closing === unit.lastDay(lastKey) ? '' : `to ${dateText(closing, lastKey)}`
}

export const coverageOf = (
  unit: CoverageUnit,
  firstKey: string,
  lastKey: string,
  opening: string,
  closing: string,
  isOpen: boolean
): string => {
  const from =
    opening === addDays(unit.firstDay(firstKey), -1) ? '' : `from ${dateText(opening, firstKey)}`
  return [from, closingCoverage(unit, lastKey, closing, isOpen)].filter(Boolean).join(' ')
}

const coversNote = (unit: PeriodUnit, { key, opening, rows }: PeriodRows): string => {
  const start = addDays(opening.date, 1)
  const covered = unit.index(key) - unit.index(unit.keyOf(start)) + 1
  const gap = gapText(start, addDays(rows[0].date, -1))
  return `Covers ${count(covered, unit.name)}, no daily summary for ${gap}`
}

const gapsNote = (rows: PortfolioSummaryDto[]): string => {
  const runs = rows.slice(1).flatMap(({ date }, index) => {
    const previous = rows[index].date
    return daysBetween(previous, date) > 1 ? [gapText(addDays(previous, 1), addDays(date, -1))] : []
  })
  return runs.length ? `No daily summary for ${runs.join(', ')}` : ''
}

export const noteOf = (
  unit: PeriodUnit,
  group: PeriodRows,
  isSingle: boolean,
  isLatest: boolean,
  percent: number | null
) => {
  const { opening, rows, last } = group
  const closing = rows[rows.length - 1].date
  const isEarlyClose = !isLatest && closing !== last
  return [
    isSingle ? '' : coversNote(unit, group),
    gapsNote(isSingle ? [opening, ...rows] : rows),
    isEarlyClose ? `No daily summary after ${formatDayMonth(closing)}` : '',
    percent === null ? 'Percentage unavailable' : '',
  ]
    .filter(Boolean)
    .join(SEPARATOR)
}
