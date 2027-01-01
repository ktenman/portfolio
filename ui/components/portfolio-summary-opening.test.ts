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

const RANGE_CHANGE = { changeAmount: 100, changePercent: 1, addedAmount: 500, openingProfit: 0 }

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

const PortfolioChart = { props: ['data', 'added'], template: '<div />' }

const mountPage = (queryClient = new QueryClient()) =>
  mount(PortfolioSummary, {
    global: { plugins: [[VueQueryPlugin, { queryClient }]], stubs: { PortfolioChart } },
  })

const settle = async () => {
  for (let tick = 0; tick < 10; tick++) await new Promise(resolve => setTimeout(resolve, 0))
}

const createClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } })

const selectYear = async (wrapper: ReturnType<typeof mountPage>, year: number) => {
  await wrapper.get('[aria-controls="period-picker"]').trigger('click')
  const years = wrapper.findAll('[aria-label="Calendar year"] button')
  await years.find(button => button.text() === String(year))!.trigger('click')
  await settle()
}

const openYear = async (year: number) => {
  const wrapper = mountPage(createClient())
  await settle()
  await selectYear(wrapper, year)
  return wrapper
}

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
    vi.mocked(portfolioSummaryService.getRangeChange).mockResolvedValue(RANGE_CHANGE)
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

  it('shows each year-end balance and restores the current balance on a preset', async () => {
    const current = { ...TODAY_SUMMARY, date: '2027-01-02', totalValue: 4000 }
    const closes = [
      { ...TODAY_SUMMARY, date: '2024-12-31', totalValue: 1000.12 },
      { ...TODAY_SUMMARY, date: '2025-12-31', totalValue: 2045.78 },
      { ...TODAY_SUMMARY, date: '2026-12-31', totalValue: 3078.97 },
    ]
    vi.mocked(portfolioSummaryService.getCurrent).mockResolvedValue(current)
    vi.mocked(portfolioSummaryService.getSeries).mockResolvedValue([...closes].reverse())
    const wrapper = mountPage(createClient())
    await settle()
    const balance = () => wrapper.get('.portfolio-headline h1').text()
    for (const close of closes) {
      await selectYear(wrapper, Number(close.date.slice(0, 4)))
      expect(balance()).toBe(formatCurrencyWithSymbol(close.totalValue))
      expect(wrapper.get('.headline-asof').text()).toBe(`as of 31.12.${close.date.slice(2, 4)}`)
    }
    await wrapper.get('[aria-label="Chart period"] button').trigger('click')
    await settle()
    expect(balance()).toBe(formatCurrencyWithSymbol(current.totalValue))
  })

  it('uses the last available day inside the year when December 31 is missing', async () => {
    const last = { ...TODAY_SUMMARY, date: '2024-12-29', totalValue: 984.65 }
    vi.mocked(portfolioSummaryService.getSeries).mockResolvedValue([last])
    const wrapper = await openYear(2024)
    expect(wrapper.get('.portfolio-headline h1').text()).toBe(
      formatCurrencyWithSymbol(last.totalValue)
    )
    expect(wrapper.get('.headline-asof').text()).toBe('as of 29.12.24')
    await wrapper.get('[data-testid="period-back"]').trigger('click')
    await settle()
    expect(wrapper.get('.portfolio-headline h1').text()).toBe(
      formatCurrencyWithSymbol(TODAY_SUMMARY.totalValue)
    )
  })

  it('does not present the live balance while year history is loading', async () => {
    vi.mocked(portfolioSummaryService.getSeries).mockImplementation(range =>
      range === TimeRange.MAX ? unanswered() : Promise.resolve(SERIES_RESPONSE)
    )
    const wrapper = await openYear(2025)
    expect(wrapper.find('.portfolio-headline h1').exists()).toBe(false)
  })

  it('withholds annual returns when the series request fails despite a current balance', async () => {
    vi.mocked(portfolioSummaryService.getSeries).mockImplementation(async range => {
      if (range === TimeRange.MAX) throw new Error('History unavailable')
      return SERIES_RESPONSE
    })
    const wrapper = await openYear(2025)
    expect(wrapper.text()).toContain('History unavailable')
    expect(wrapper.find('.portfolio-headline h1').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('No portfolio data')
    expect(wrapper.find('.range-line').exists()).toBe(false)
    expect(wrapper.findComponent(PortfolioChart).exists()).toBe(false)
    expect(wrapper.get('[data-testid="period-back"]').text()).toBe('Back to 1M')
  })

  it('returns to the previous preset from an empty year', async () => {
    const wrapper = await openYear(2026)
    expect(wrapper.text()).toContain('No portfolio data for 2026')
    expect(wrapper.find('.portfolio-headline h1').exists()).toBe(false)
    await wrapper.get('[data-testid="period-back"]').trigger('click')
    await settle()
    expect(wrapper.get('[aria-controls="period-picker"]').text()).toBe('More')
    expect(wrapper.findComponent(PortfolioChart).exists()).toBe(true)
  })

  it('shows first-day earnings and Back when the year is too short to zoom', async () => {
    vi.mocked(portfolioSummaryService.getSeries).mockResolvedValue([])
    const wrapper = await openYear(2025)
    const { withoutEarnings } = wrapper.getComponent(PortfolioChart).props().data
    expect(withoutEarnings[0]).toBeCloseTo(TODAY_SUMMARY.totalValue - TODAY_SUMMARY.totalProfit)
    expect(wrapper.get('[data-testid="period-back"]').text()).toBe('Back to 1M')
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

  it.each([
    [0.01, 'Nothing added'],
    [-0.99, 'Nothing added'],
    [1, '€1.00 added'],
    [-1, '€1.00 taken out'],
  ])('takes added money under a euro for rounding: %d', async (addedAmount, words) => {
    vi.mocked(portfolioSummaryService.getRangeChange).mockResolvedValue({
      ...RANGE_CHANGE,
      addedAmount,
    })
    const wrapper = mountPage()
    await settle()

    expect(wrapper.get('[data-testid="added-money"]').text()).toBe(words)
  })

  it.each(['getRangeChange', 'getSeries', 'getIntraday'] as const)(
    'mixes no figures of two ranges in the chart while %s is unanswered',
    async request => {
      localStorage.setItem(STORAGE_KEYS.SUMMARY_CHART_RANGE, TimeRange.ONE_WEEK)
      const wrapper = mountPage()
      await settle()
      const chart = wrapper.getComponent(PortfolioChart)
      const before = chart.props().added
      vi.mocked(portfolioSummaryService[request]).mockImplementation(unanswered)

      await wrapper.get('[data-testid="chart-controls"] button').trigger('click')
      await settle()

      const { added, data } = chart.props()
      expect([before, added, data.withoutEarnings[0]]).toEqual([
        500,
        undefined,
        data.totalValues[0],
      ])
    }
  )

  it('mixes no figures of two ranges after two quick switches', async () => {
    const wrapper = mountPage()
    await settle()
    const [day, week] = wrapper.findAll('[data-testid="chart-controls"] button')
    vi.mocked(portfolioSummaryService.getRangeChange).mockImplementation(unanswered)
    await day.trigger('click')
    await settle()
    vi.mocked(portfolioSummaryService.getSeries).mockImplementation(unanswered)
    await week.trigger('click')
    await settle()

    expect(wrapper.getComponent(PortfolioChart).props('added')).toBeUndefined()
  })

  it('measures what was earned from the profit the range opened with', async () => {
    const wrapper = mountPage()
    await settle()

    const { totalValue, totalProfit } = TODAY_SUMMARY
    const { withoutEarnings } = wrapper.getComponent(PortfolioChart).props().data
    expect(withoutEarnings[withoutEarnings.length - 1]).toBeCloseTo(totalValue - totalProfit)
  })

  it('measures what a zoomed period earned from its first day', async () => {
    const wrapper = mountPage()
    await settle()

    const chart = wrapper.getComponent(PortfolioChart)
    chart.vm.$emit('update:period', { from: '2025-12-01', to: '2025-12-20' })
    chart.vm.$emit('zoom')
    await settle()

    const { totalValues, withoutEarnings } = chart.props().data
    expect(withoutEarnings[0]).toBeCloseTo(totalValues[0])
  })

  it('switches the buttons of the lines off while the chart compares', async () => {
    localStorage.setItem(STORAGE_KEYS.SUMMARY_CHART_MODE, 'sp500')
    const points = SERIES_RESPONSE.map(({ date }) => ({ date, price: 100 }))
    vi.mocked(portfolioSummaryService.getBenchmark).mockResolvedValue(points)
    const wrapper = mountPage()
    await settle()

    expect(wrapper.getComponent(ChartModeToggle).props('comparing')).toBe(true)
  })

  it.each(['pointerenter', 'focusin'])(
    'asks for the benchmarks as soon as their switch gets a %s',
    async event => {
      const wrapper = mountPage()
      await settle()
      const before = vi.mocked(portfolioSummaryService.getBenchmark).mock.calls.length

      await wrapper.get('[aria-label="Compare"]').trigger(event)

      const { calls } = vi.mocked(portfolioSummaryService.getBenchmark).mock
      expect([before, calls.length]).toEqual([0, 2])
    }
  )
})
