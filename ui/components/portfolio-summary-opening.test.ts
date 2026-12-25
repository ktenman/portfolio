import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import PortfolioSummary from './portfolio-summary.vue'
import ChartModeToggle from './portfolio/chart-mode-toggle.vue'
import LoadingVeil from './shared/loading-veil.vue'
import SkeletonLoader from './shared/skeleton-loader.vue'
import { portfolioSummaryService, transactionsService } from '../services/api'
import { STORAGE_KEYS } from '../constants'
import { TimeRange } from '../models/generated/domain-models'
import { formatCurrencyWithSymbol } from '../utils/formatters'
import { SERIES_RESPONSE, TODAY_SUMMARY } from '../tests/visual/summary-fixture'

const loadChart = vi.hoisted(() => vi.fn())

vi.mock('../services/api')
vi.mock('../composables/use-confirm', () => ({ useConfirm: () => ({ confirm: vi.fn() }) }))
vi.mock('./portfolio/portfolio-chart.vue', () => {
  loadChart()
  return { __esModule: true, default: { template: '<div />' } }
})

enableAutoUnmount(afterEach)

const HISTORICAL = {
  content: SERIES_RESPONSE,
  totalElements: SERIES_RESPONSE.length,
  totalPages: 1,
  size: 30,
  number: 0,
}

const unanswered = () => new Promise<never>(() => {})

const asked = () => ({
  historical: vi.mocked(portfolioSummaryService.getHistorical).mock.calls.length,
  current: vi.mocked(portfolioSummaryService.getCurrent).mock.calls.length,
  series: vi.mocked(portfolioSummaryService.getSeries).mock.calls.length,
  intraday: vi.mocked(portfolioSummaryService.getIntraday).mock.calls.length,
  rangeChange: vi.mocked(portfolioSummaryService.getRangeChange).mock.calls.length,
  benchmark: vi.mocked(portfolioSummaryService.getBenchmark).mock.calls.length,
  platforms: vi.mocked(transactionsService.getPlatforms).mock.calls.length,
})

const seriesCalls = (range: TimeRange) =>
  vi.mocked(portfolioSummaryService.getSeries).mock.calls.filter(([asked]) => asked === range)

const mountPage = (queryClient = new QueryClient()) =>
  mount(PortfolioSummary, { global: { plugins: [[VueQueryPlugin, { queryClient }]] } })

const settle = async () => {
  for (let tick = 0; tick < 10; tick++) await new Promise(resolve => setTimeout(resolve, 0))
}

const createClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } })

const revisit = async () => {
  const queryClient = createClient()
  const lastVisit = mountPage(queryClient)
  await settle()
  lastVisit.unmount()
  queryClient.invalidateQueries({ refetchType: 'none' })
  return () => mountPage(queryClient)
}

describe('PortfolioSummary opening', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem(STORAGE_KEYS.SELECTED_SUMMARY_PLATFORMS, JSON.stringify(['LHV']))
    vi.clearAllMocks()
    vi.mocked(portfolioSummaryService.getHistorical).mockResolvedValue(HISTORICAL)
    vi.mocked(portfolioSummaryService.getCurrent).mockResolvedValue(TODAY_SUMMARY)
    vi.mocked(portfolioSummaryService.getSeries).mockResolvedValue(SERIES_RESPONSE)
    vi.mocked(portfolioSummaryService.getRangeChange).mockResolvedValue({
      changeAmount: 0,
      changePercent: 0,
    })
    vi.mocked(portfolioSummaryService.getBenchmark).mockResolvedValue([])
    vi.mocked(portfolioSummaryService.getIntraday).mockResolvedValue([])
    vi.mocked(transactionsService.getPlatforms).mockResolvedValue(['LHV'])
  })

  it('loads the file of the chart before the first figures arrive', async () => {
    vi.mocked(portfolioSummaryService.getCurrent).mockImplementation(unanswered)
    mountPage()

    await settle()

    expect(loadChart).toHaveBeenCalledOnce()
  })

  it('asks only for the figures of today when the reader returns to the tab', async () => {
    localStorage.setItem(STORAGE_KEYS.SUMMARY_CHART_RANGE, TimeRange.ONE_DAY)
    localStorage.setItem(STORAGE_KEYS.SUMMARY_CHART_MODE, 'sp500')
    mountPage()
    await settle()
    vi.clearAllMocks()

    window.dispatchEvent(new Event('visibilitychange'))
    await settle()

    expect(asked()).toEqual({
      historical: 0,
      current: 1,
      series: 0,
      intraday: 1,
      rangeChange: 1,
      benchmark: 0,
      platforms: 0,
    })
  })

  it('shows the platform buttons of the last visit while the platforms are asked again', async () => {
    localStorage.setItem(
      `${STORAGE_KEYS.SELECTED_SUMMARY_PLATFORMS}_available`,
      JSON.stringify(['LHV', 'TREZOR'])
    )
    vi.mocked(transactionsService.getPlatforms).mockImplementation(unanswered)

    const wrapper = mountPage()
    await settle()

    expect(
      wrapper.findAll('.platform-buttons .platform-btn:not(.platform-btn-ghost)')
    ).toHaveLength(2)
  })

  it('shows the last figures with no placeholder over them while they are asked again', async () => {
    const reopen = await revisit()
    vi.mocked(portfolioSummaryService.getHistorical).mockImplementation(unanswered)
    vi.mocked(portfolioSummaryService.getCurrent).mockImplementation(unanswered)
    vi.mocked(portfolioSummaryService.getSeries).mockImplementation(unanswered)

    const wrapper = reopen()

    expect([
      wrapper.find('.portfolio-headline h1').text(),
      wrapper.findComponent(SkeletonLoader).exists(),
      wrapper.findComponent(LoadingVeil).exists(),
    ]).toEqual([formatCurrencyWithSymbol(TODAY_SUMMARY.totalValue), false, false])
  })

  it('keeps the last figures under the error when asking again fails', async () => {
    const reopen = await revisit()
    vi.mocked(portfolioSummaryService.getHistorical).mockRejectedValue(new Error('Server is down'))
    const wrapper = reopen()

    await settle()

    expect([
      wrapper.find('.alert-danger').text(),
      wrapper.find('.portfolio-headline h1').text(),
    ]).toEqual(['Server is down', formatCurrencyWithSymbol(TODAY_SUMMARY.totalValue)])
  })

  it('asks again for the older days kept from the last visit', async () => {
    const queryClient = createClient()
    const key = ['portfolio-summary', 'daily-calendar-history', ['LHV']]
    queryClient.setQueryData(key, SERIES_RESPONSE)
    queryClient.invalidateQueries({ refetchType: 'none' })
    mountPage(queryClient)

    await settle()

    expect(seriesCalls(TimeRange.MAX)).toHaveLength(1)
  })

  it('asks once for the days of the calendar on the first visit of a new day', async () => {
    vi.mocked(portfolioSummaryService.getCurrent)
      .mockResolvedValueOnce({ ...TODAY_SUMMARY, date: '2025-12-30' })
      .mockResolvedValue(TODAY_SUMMARY)
    const reopen = await revisit()
    vi.mocked(portfolioSummaryService.getSeries).mockClear().mockImplementation(unanswered)
    reopen()

    await settle()

    expect(seriesCalls(TimeRange.SIX_MONTHS)).toHaveLength(1)
  })

  it('shows only the error when nothing was ever loaded', async () => {
    vi.mocked(portfolioSummaryService.getHistorical).mockRejectedValue(new Error('Server is down'))
    vi.mocked(portfolioSummaryService.getCurrent).mockRejectedValue(new Error('Server is down'))
    const wrapper = mountPage(createClient())

    await settle()

    expect([
      wrapper.find('.alert-danger').text(),
      wrapper.find('.portfolio-headline').exists(),
    ]).toEqual(['Server is down', false])
  })

  it.each(['pointerenter', 'focusin'])(
    'asks for the benchmarks as soon as their switch gets a %s',
    async event => {
      const wrapper = mountPage()
      await settle()
      const before = vi.mocked(portfolioSummaryService.getBenchmark).mock.calls.length

      await wrapper.findComponent(ChartModeToggle).trigger(event)

      const { calls } = vi.mocked(portfolioSummaryService.getBenchmark).mock
      expect([before, calls.length]).toEqual([0, 2])
    }
  )
})
