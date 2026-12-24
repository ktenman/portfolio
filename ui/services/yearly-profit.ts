import type { PortfolioSummaryDto } from '../models/generated/domain-models'
import { buildPeriodProfit, YEAR, type PeriodProfit, type PeriodUnit } from './period-profit'

const shiftYears = (key: string, years: number): string => String(Number(key) + years)

const CALENDAR_YEAR: PeriodUnit = {
  ...YEAR,
  name: 'year',
  steps: [1, 5, 10, 20],
  move: shiftYears,
  shiftYears,
  index: Number,
  label: year => year,
  title: year => year,
  span: (...months) => [...new Set(months.map(YEAR.keyOf))].join(' – '),
  yearKeys: year => [year],
  rankGroup: () => '',
}

export const buildYearlyProfit = (
  summaries: PortfolioSummaryDto[],
  today: string
): PeriodProfit | null => buildPeriodProfit(summaries, today, CALENDAR_YEAR)
