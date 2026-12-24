import type { PortfolioSummaryDto } from '../models/generated/domain-models'
import {
  addDays,
  daysBetween,
  formatDayRange,
  formatMonthSpan,
  isoWeekOf,
  mondayOfWeek,
  weekKey,
  weekNumber,
  weeksInYear,
} from '../utils/iso-dates'
import { SEPARATOR } from './daily-profit-calendar'
import { buildPeriodProfit, type PeriodProfit, type PeriodUnit } from './period-profit'
import type { PeriodSlot, PeriodYear } from './period-profit-years'

const FIXED_MONDAY = '2000-01-03'

const sundayOf = (key: string): string => addDays(mondayOfWeek(key), 6)

const yearKeys = (year: string): string[] =>
  Array.from({ length: weeksInYear(Number(year)) }, (_, index) => weekKey(year, index + 1))

const shiftYears = (key: string, years: number): string => {
  const year = Number(key.slice(0, 4)) + years
  return weekKey(year, Math.min(weekNumber(key), weeksInYear(year)))
}

const WEEK: PeriodUnit = {
  name: 'week',
  steps: [0.2, 0.6, 1.5, 3],
  keyOf: isoWeekOf,
  firstDay: mondayOfWeek,
  lastDay: sundayOf,
  move: (key, count) => isoWeekOf(addDays(mondayOfWeek(key), 7 * count)),
  shiftYears,
  index: key => daysBetween(FIXED_MONDAY, mondayOfWeek(key)) / 7,
  label: key => `W${key.slice(6)} ${key.slice(0, 4)}`,
  title: key =>
    `Week ${weekNumber(key)}${SEPARATOR}${formatDayRange(mondayOfWeek(key), sundayOf(key))}`,
  span: formatMonthSpan,
  yearKeys,
  rankGroup: ({ key, isOpen }) => (isOpen ? null : key.slice(0, 4)),
  openCoverage: () => 'so far',
}

export const buildWeeklyProfit = (
  summaries: PortfolioSummaryDto[],
  today: string
): PeriodProfit | null => buildPeriodProfit(summaries, today, WEEK)

const thursdayMonth = (key: string): number => new Date(addDays(mondayOfWeek(key), 3)).getUTCMonth()

export const weeksByMonth = ({ year, slots }: PeriodYear): PeriodSlot[][] => {
  const months = yearKeys(year).map(thursdayMonth)
  return Array.from({ length: 12 }, (_, month) =>
    slots.filter((_, index) => months[index] === month)
  )
}
