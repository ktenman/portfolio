import type { Chart } from 'chart.js'
import {
  DiversificationHoldingDto,
  InstrumentDto,
  TransactionResponseDto,
  PortfolioSummaryDto,
  ProviderName,
  RangeChangeDto,
  Platform,
  TransactionType,
} from '../models/generated/domain-models'
import {
  buildDailyProfitCalendar,
  type DailyProfitCalendar,
} from '../services/daily-profit-calendar'
import type { Page } from '../models/page'
import { buildMonthlyProfit } from '../services/monthly-profit'
import type { PeriodProfit } from '../services/period-profit'
import { mergeHistoricalWithCurrent } from '../services/summary-aggregator'
import { buildWeeklyProfit } from '../services/weekly-profit'
import { buildYearlyProfit } from '../services/yearly-profit'
import { SERIES_RESPONSE, TODAY_SUMMARY } from './visual/summary-fixture'
import { addDays, isoWeekOf } from '../utils/iso-dates'

export const mockPlatforms = [
  { name: 'AVIVA', displayName: 'Aviva' },
  { name: 'COINBASE', displayName: 'Coinbase' },
  { name: 'IBKR', displayName: 'IBKR' },
  { name: 'LHV', displayName: 'LHV' },
  { name: 'LIGHTYEAR', displayName: 'Lightyear' },
  { name: 'LIGHTYEAR_BUSINESS', displayName: 'Lightyear Business' },
  { name: 'REVOLUT_X', displayName: 'Revolut X' },
  { name: 'SWEDBANK', displayName: 'Swedbank' },
  { name: 'TRADING212', displayName: 'Trading 212' },
  { name: 'TREZOR', displayName: 'Trezor' },
  { name: 'UNKNOWN', displayName: 'Unknown' },
]

export const instrumentDataTableStub = {
  name: 'DataTable',
  props: ['items', 'columns', 'isLoading', 'isError', 'errorMessage', 'emptyMessage'],
  template: `
      <div>
        <div class="mobile-cards-wrapper">
          <div v-for="item in items" :key="item.id" class="mobile-card">
            <slot name="mobile-card" :item="item" />
          </div>
          <slot name="mobile-footer" />
        </div>
        <table>
          <tbody>
            <tr v-for="item in items" :key="item.id">
              <td><slot name="cell-instrument" :item="item" /></td>
              <td><slot name="cell-type" :item="item" /></td>
              <td><slot name="cell-currentPrice" :item="item" /></td>
              <td><slot name="cell-totalInvestment" :item="item" /></td>
              <td><slot name="cell-currentValue" :item="item" /></td>
              <td><slot name="cell-profit" :item="item" /></td>
              <td><slot name="actions" :item="item" /></td>
            </tr>
          </tbody>
        </table>
      </div>
    `,
}

export const createInstrumentDto = (overrides?: Partial<InstrumentDto>): InstrumentDto => ({
  id: 1,
  symbol: 'TEST',
  name: 'Test Instrument',
  category: 'ETF',
  baseCurrency: 'EUR',
  currentPrice: 100,
  quantity: 10,
  providerName: ProviderName.FT,
  totalInvestment: 1000,
  currentValue: 1000,
  profit: 0,
  realizedProfit: 0,
  unrealizedProfit: 0,
  xirr: 0,
  platforms: [],
  priceChangeAmount: 0,
  priceChangePercent: 0,
  ter: null,
  xirrAnnualReturn: null,
  firstTransactionDate: '2024-01-01',
  fundCurrency: null,
  logoUuid: null,
  uuid: null,
  logoVersion: null,
  ...overrides,
})

export const createTransactionDto = (
  overrides?: Partial<TransactionResponseDto>
): TransactionResponseDto => ({
  id: 1,
  instrumentId: 1,
  symbol: 'TEST',
  name: 'Test Instrument',
  transactionType: TransactionType.BUY,
  quantity: 10,
  price: 100,
  transactionDate: '2023-01-01',
  platform: Platform.TRADING212,
  realizedProfit: null,
  unrealizedProfit: 0,
  averageCost: 100,
  remainingQuantity: 10,
  commission: 0,
  currency: 'EUR',
  ...overrides,
})

export const createPortfolioSummaryDto = (
  overrides?: Partial<PortfolioSummaryDto>
): PortfolioSummaryDto => ({
  date: '2023-01-01',
  totalValue: 10000,
  xirrAnnualReturn: 0.1,
  realizedProfit: 0,
  unrealizedProfit: 1000,
  totalProfit: 1000,
  earningsPerDay: 10,
  earningsPerMonth: 300,
  totalProfitChange24h: null,
  totalProfitChange24hPercent: null,
  ...overrides,
})

export const createRangeChangeDto = (overrides?: Partial<RangeChangeDto>): RangeChangeDto => ({
  changeAmount: 0,
  changePercent: 0,
  addedAmount: 0,
  openingProfit: 0,
  ...overrides,
})

export const createCalendarRow = (
  date: string,
  totalProfit: number,
  totalValue = 100000
): PortfolioSummaryDto =>
  createPortfolioSummaryDto({ date, totalProfit, totalValue, xirrAnnualReturn: 0.2069 })

export const createCalendarRows = (): PortfolioSummaryDto[] => [
  createCalendarRow('2025-12-01', 1000),
  createCalendarRow('2025-12-02', 1300),
  createCalendarRow('2025-12-03', 700),
  createCalendarRow('2025-12-04', 720),
  createCalendarRow('2025-12-06', 1920),
  createCalendarRow('2025-12-07', 1980),
  createCalendarRow('2025-12-08', 1880),
  createCalendarRow('2025-12-09', 2580),
]

export const createPeriodRows = (): PortfolioSummaryDto[] => [
  createCalendarRow('2024-12-28', 100),
  createCalendarRow('2024-12-29', 400),
  createCalendarRow('2024-12-30', 300),
  createCalendarRow('2025-06-28', 1000),
  createCalendarRow('2025-06-29', 900),
  createCalendarRow('2025-06-30', 1500),
  createCalendarRow('2025-12-29', 2000),
  createCalendarRow('2025-12-30', 2600),
  createCalendarRow('2025-12-31', 2500),
]

export const createDailyProfitCalendar = (
  rows: PortfolioSummaryDto[] = createCalendarRows(),
  today = '2030-01-01',
  lastDay?: string
): DailyProfitCalendar => {
  const calendar = buildDailyProfitCalendar(rows, today, lastDay)
  if (!calendar) throw new Error('expected a calendar')
  return calendar
}

export const createMonthlyProfit = (
  rows: PortfolioSummaryDto[] = mergeHistoricalWithCurrent(SERIES_RESPONSE, TODAY_SUMMARY),
  today = '2026-01-15'
): PeriodProfit => buildMonthlyProfit(rows, today)!

export const createWeeklyProfit = (
  rows: PortfolioSummaryDto[] = mergeHistoricalWithCurrent(SERIES_RESPONSE, TODAY_SUMMARY),
  today = '2026-01-15'
): PeriodProfit => buildWeeklyProfit(rows, today)!

export const createYearlyProfit = (
  rows: PortfolioSummaryDto[] = [
    createCalendarRow('2023-03-01', 0),
    createCalendarRow('2023-12-31', 8000),
    createCalendarRow('2024-12-31', 5000),
    createCalendarRow('2025-12-31', 17000),
    createCalendarRow('2026-12-24', 17500),
  ],
  today = '2026-12-24'
): PeriodProfit => buildYearlyProfit(rows, today)!

export const createMissingMonthRows = (): PortfolioSummaryDto[] => [
  createCalendarRow('2021-06-30', 0),
  createCalendarRow('2021-07-31', 100),
  createCalendarRow('2021-09-30', 200),
]

export const createMissingWeekProfit = (): PeriodProfit =>
  createWeeklyProfit(
    Array.from({ length: 120 }, (_, index) => addDays('2023-12-31', 7 * index))
      .filter(date => isoWeekOf(date) !== '2025-W10')
      .map((date, index) => createCalendarRow(date, index)),
    '2026-04-12'
  )

export const createHoldingDto = (name: string, percentage: number): DiversificationHoldingDto => ({
  name,
  percentage,
  ticker: null,
  inEtfs: 'VWCE',
})

export const createHoldingsPage = (
  content: DiversificationHoldingDto[],
  totalElements = content.length,
  number = 0
): Page<DiversificationHoldingDto> => ({
  content,
  totalElements,
  number,
  size: 100,
  totalPages: Math.ceil(totalElements / 100),
})

export class FakeEventSource extends EventTarget {
  static readonly CLOSED = 2
  static instances: FakeEventSource[] = []
  readyState = 0
  onopen: ((event: Event) => void) | null = null
  onerror: ((event: Event) => void) | null = null

  constructor(readonly url: string) {
    super()
    FakeEventSource.instances.push(this)
  }

  close() {
    this.readyState = FakeEventSource.CLOSED
  }
}

export const fakeChart = (overrides: Record<string, unknown> = {}) =>
  ({
    width: 400,
    height: 300,
    chartArea: { left: 40, right: 360, top: 20, bottom: 220 },
    scales: {
      x: {
        top: 220,
        options: {
          grid: { drawTicks: true, tickLength: 25 },
          ticks: { padding: 3, font: { size: 11 } },
        },
        getPixelForValue: (index: number) => 40 + index * 160,
      },
      y: { min: 1000, max: 2000 },
    },
    legend: {
      legendHitBoxes: [
        { left: 50, top: 270, width: 60, height: 12 },
        { left: 126, top: 270, width: 70, height: 12 },
      ],
    },
    ...overrides,
  }) as unknown as Chart<'line'>
