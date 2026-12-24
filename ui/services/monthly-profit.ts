import type { PortfolioSummaryDto } from '../models/generated/domain-models'
import { formatSignedNumber } from '../utils/formatters'
import {
  addMonths,
  formatDayMonth,
  formatFullMonth,
  formatMonth,
  formatMonthSpan,
  lastDayOfMonth,
} from '../utils/iso-dates'
import { buildPeriodProfit, printed, type PeriodProfit, type PeriodUnit } from './period-profit'

export const MONTH_STEPS = [0.3, 1, 2.5, 5]

const MONTH: PeriodUnit = {
  name: 'month',
  steps: MONTH_STEPS,
  keyOf: date => date.slice(0, 7),
  firstDay: key => `${key}-01`,
  lastDay: lastDayOfMonth,
  move: addMonths,
  shiftYears: (key, years) => addMonths(key, 12 * years),
  index: key => Number(key.slice(0, 4)) * 12 + Number(key.slice(5, 7)),
  label: formatMonth,
  title: formatFullMonth,
  span: formatMonthSpan,
  yearKeys: year => Array.from({ length: 12 }, (_, index) => addMonths(`${year}-01`, index)),
  rankGroup: () => '',
  openCoverage: closing => `to ${formatDayMonth(closing)}`,
}

export const buildMonthlyProfit = (
  summaries: PortfolioSummaryDto[],
  today: string
): PeriodProfit | null => buildPeriodProfit(summaries, today, MONTH)

export const formatMonthCell = (percent: number | null): string => {
  if (percent === null) return '—'
  const rounded = printed(percent)
  return formatSignedNumber(rounded, Math.abs(rounded) >= 100 ? 0 : 1)
}
