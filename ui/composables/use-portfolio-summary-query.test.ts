import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ref, type Ref } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { usePortfolioSummaryQuery } from './use-portfolio-summary-query'
import { portfolioSummaryService } from '../services/api'
import { STORAGE_KEYS } from '../constants'
import { renderWithProviders } from '../tests/test-utils'
import type {
  IntradaySummaryPointDto,
  PortfolioSummaryDto,
} from '../models/generated/domain-models'
import type { Page } from '../models/page'
import { createPortfolioSummaryDto, createRangeChangeDto } from '../tests/fixtures'
import { BenchmarkIndex, TimeRange } from '../models/generated/domain-models'

vi.mock('../services/api')

const mockCurrentSummary: PortfolioSummaryDto = createPortfolioSummaryDto({
  date: '2023-12-31',
  totalValue: 50000,
  totalProfit: 5000,
  xirrAnnualReturn: 0.12,
  earningsPerDay: 100,
  earningsPerMonth: 3000,
})

const mockHistoricalSummaries = [
  createPortfolioSummaryDto({
    date: '2023-12-29',
    totalValue: 49500,
    totalProfit: 5000,
    xirrAnnualReturn: 0.12,
    earningsPerDay: 100,
    earningsPerMonth: 3000,
  }),
  createPortfolioSummaryDto({
    date: '2023-12-30',
    totalValue: 49750,
    totalProfit: 5000,
    xirrAnnualReturn: 0.12,
    earningsPerDay: 100,
    earningsPerMonth: 3000,
  }),
]
const mockIntradayPoints: IntradaySummaryPointDto[] = [
  {
    date: '2023-12-31T09:00:00Z',
    totalValue: 49900,
    totalProfit: 4900,
    xirrAnnualReturn: 0.1859,
    earningsPerMonth: 3000,
  },
  {
    date: '2023-12-31T09:05:00Z',
    totalValue: 50100,
    totalProfit: 5100,
    xirrAnnualReturn: 0.1861,
    earningsPerMonth: 3010,
  },
]

const mockPage: Page<PortfolioSummaryDto> = {
  content: mockHistoricalSummaries,
  totalElements: 100,
  totalPages: 3,
  size: 40,
  number: 0,
}

describe('usePortfolioSummaryQuery', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
    vi.mocked(portfolioSummaryService.getHistorical).mockResolvedValue(mockPage)
    vi.mocked(portfolioSummaryService.getCurrent).mockResolvedValue(mockCurrentSummary)
    vi.mocked(portfolioSummaryService.getSeries).mockResolvedValue(mockHistoricalSummaries)
    vi.mocked(portfolioSummaryService.getRangeChange).mockResolvedValue(createRangeChangeDto())
    vi.mocked(portfolioSummaryService.getBenchmark).mockResolvedValue([])
    vi.mocked(portfolioSummaryService.getIntraday).mockResolvedValue([])
  })

  const setupQuery = (platforms?: Ref<string[]>, range?: Ref<TimeRange>) => {
    let queryResult: ReturnType<typeof usePortfolioSummaryQuery> | null = null

    const TestComponent = {
      setup() {
        queryResult = usePortfolioSummaryQuery(platforms, range)
        return { queryResult }
      },
      template: '<div>{{ queryResult.isLoading.value ? "Loading" : "Loaded" }}</div>',
    }

    const wrapper = renderWithProviders(TestComponent)

    return {
      queryResult: queryResult!,
      queryClient: wrapper.queryClient,
      wrapper: wrapper,
    }
  }

  describe('data fetching and transformation', () => {
    it('should merge historical and current summaries correctly', async () => {
      const { queryResult } = setupQuery()

      await vi.waitFor(() => !queryResult.isLoading.value, { timeout: 5000 })
      await flushPromises()

      const summaries = queryResult.summaries.value
      expect(summaries).toHaveLength(3)
      expect(summaries.find(s => s.date === '2023-12-31')).toEqual(mockCurrentSummary)
      expect(summaries.filter(s => s.date === '2023-12-29')).toHaveLength(1)
    })

    it('should replace existing summary when current matches historical date', async () => {
      const duplicateSummary = createPortfolioSummaryDto({
        ...mockCurrentSummary,
        totalValue: 55000,
      })
      vi.mocked(portfolioSummaryService.getCurrent).mockResolvedValue(duplicateSummary)

      const historicalWithDuplicate = [
        createPortfolioSummaryDto({ ...mockCurrentSummary, totalValue: 48000 }),
        ...mockHistoricalSummaries,
      ]

      vi.mocked(portfolioSummaryService.getHistorical).mockResolvedValue({
        ...mockPage,
        content: historicalWithDuplicate,
      })

      const { queryResult } = setupQuery()
      await vi.waitFor(() => !queryResult.isLoading.value, { timeout: 5000 })
      await flushPromises()

      await vi.waitFor(
        () => {
          const summaries = queryResult.summaries.value
          return summaries.length > 0
        },
        { timeout: 5000 }
      )

      const summaries = queryResult.summaries.value
      const dec31Summaries = summaries.filter(s => s.date === '2023-12-31')
      expect(dec31Summaries).toHaveLength(1)
      expect(dec31Summaries[0].totalValue).toBe(55000)
    })

    it('should sort summaries by date ascending', async () => {
      const { queryResult } = setupQuery()
      await vi.waitFor(() => !queryResult.isLoading.value, { timeout: 5000 })
      await flushPromises()

      await vi.waitFor(
        () => {
          const sorted = queryResult.sortedSummaries.value
          return sorted.length === 3
        },
        { timeout: 5000 }
      )

      const sorted = queryResult.sortedSummaries.value
      expect(sorted).toHaveLength(3)
      expect(sorted[0].date).toBe('2023-12-29')
      expect(sorted[1].date).toBe('2023-12-30')
      expect(sorted[2].date).toBe('2023-12-31')
    })

    it('should reverse sort summaries correctly', async () => {
      const { queryResult } = setupQuery()
      await vi.waitFor(() => !queryResult.isLoading.value, { timeout: 5000 })
      await flushPromises()

      await vi.waitFor(
        () => {
          const reversed = queryResult.reversedSummaries.value
          return reversed.length === 3
        },
        { timeout: 5000 }
      )

      const reversed = queryResult.reversedSummaries.value
      expect(reversed).toHaveLength(3)
      expect(reversed[0].date).toBe('2023-12-31')
      expect(reversed[1].date).toBe('2023-12-30')
      expect(reversed[2].date).toBe('2023-12-29')
    })
  })

  describe('recalculation functionality', () => {
    it('should handle successful recalculation', async () => {
      const mockResponse = { message: 'Recalculation completed successfully' }
      vi.mocked(portfolioSummaryService.recalculate).mockResolvedValue(mockResponse)

      const { queryResult, queryClient } = setupQuery()
      await vi.waitFor(() => !queryResult.isLoading.value, { timeout: 5000 })

      const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries')

      queryResult.recalculate()
      await flushPromises()

      expect(portfolioSummaryService.recalculate).toHaveBeenCalled()
      await vi.waitFor(() => {
        expect(queryResult.recalculationMessage.value).toBe('Recalculation completed successfully')
        return true
      })

      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['portfolio-summary'] })
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['instruments'] })
    })

    it('should ask for the past days again after a recalculation', async () => {
      vi.mocked(portfolioSummaryService.recalculate).mockResolvedValue({ message: 'Done' })
      const { queryResult } = setupQuery()
      queryResult.loadBenchmarks()
      await flushPromises()
      vi.clearAllMocks()

      queryResult.recalculate()
      await flushPromises()

      expect([
        vi.mocked(portfolioSummaryService.getHistorical).mock.calls.length,
        vi.mocked(portfolioSummaryService.getSeries).mock.calls.length,
        vi.mocked(portfolioSummaryService.getBenchmark).mock.calls.length,
      ]).toEqual([1, 2, 2])
    })

    it('should handle recalculation error', async () => {
      vi.mocked(portfolioSummaryService.recalculate).mockRejectedValue(new Error('Network error'))

      const { queryResult } = setupQuery()
      await vi.waitFor(() => !queryResult.isLoading.value, { timeout: 5000 })

      queryResult.recalculate()
      await flushPromises()

      await vi.waitFor(() => {
        expect(queryResult.recalculationMessage.value).toBe(
          'Failed to recalculate summaries. Please try again later.'
        )
        return true
      })
    })

    it('should track recalculating state correctly', async () => {
      let resolveRecalculate: (value: { message: string }) => void
      const recalculatePromise = new Promise<{ message: string }>(resolve => {
        resolveRecalculate = resolve
      })
      vi.mocked(portfolioSummaryService.recalculate).mockReturnValue(recalculatePromise)

      const { queryResult } = setupQuery()
      await vi.waitFor(() => !queryResult.isLoading.value, { timeout: 5000 })

      expect(queryResult.isRecalculating.value).toBe(false)

      queryResult.recalculate()
      await flushPromises()

      expect(queryResult.isRecalculating.value).toBe(true)

      resolveRecalculate!({ message: 'Done' })
      await flushPromises()

      await vi.waitFor(() => !queryResult.isRecalculating.value, { timeout: 5000 })
    })
  })

  describe('error handling', () => {
    it('should handle error state', async () => {
      const errorMessage = 'Failed to fetch historical data'
      vi.mocked(portfolioSummaryService.getHistorical).mockRejectedValue(new Error(errorMessage))
      vi.mocked(portfolioSummaryService.getCurrent).mockResolvedValue(mockCurrentSummary)

      const { queryResult } = setupQuery()

      await vi.waitFor(() => !queryResult.isLoading.value, { timeout: 5000 })

      expect(queryResult.error).toBeDefined()
    })

    it('should handle empty historical data with current summary', async () => {
      vi.mocked(portfolioSummaryService.getHistorical).mockResolvedValue({
        content: [],
        totalElements: 0,
        totalPages: 0,
        size: 40,
        number: 0,
      })
      vi.mocked(portfolioSummaryService.getCurrent).mockResolvedValue(mockCurrentSummary)

      const { queryResult } = setupQuery()
      await vi.waitFor(() => !queryResult.isLoading.value, { timeout: 5000 })
      await flushPromises()

      await vi.waitFor(
        () => {
          const summaries = queryResult.summaries.value
          return summaries.length > 0
        },
        { timeout: 5000 }
      )

      expect(queryResult.summaries.value).toHaveLength(1)
      expect(queryResult.summaries.value[0]).toEqual(mockCurrentSummary)
    })

    it('should expose the range error when the chart series request fails', async () => {
      vi.mocked(portfolioSummaryService.getSeries).mockRejectedValue(
        new Error('Series unavailable')
      )

      const { queryResult } = setupQuery()

      await vi.waitFor(() => expect(queryResult.rangeError.value).toBe('Series unavailable'), {
        timeout: 5000,
      })
    })

    it('should expose the range error when the intraday request fails', async () => {
      vi.mocked(portfolioSummaryService.getIntraday).mockRejectedValue(
        new Error('Intraday unavailable')
      )

      const { queryResult } = setupQuery(undefined, ref(TimeRange.ONE_DAY))

      await vi.waitFor(() => expect(queryResult.rangeError.value).toBe('Intraday unavailable'), {
        timeout: 5000,
      })
    })

    it('should expose the range error when the range change request fails', async () => {
      vi.mocked(portfolioSummaryService.getRangeChange).mockRejectedValue(
        new Error('Range change unavailable')
      )

      const { queryResult } = setupQuery()

      await vi.waitFor(
        () => expect(queryResult.rangeError.value).toBe('Range change unavailable'),
        {
          timeout: 5000,
        }
      )
    })
  })

  describe('platform filtering', () => {
    it('should pass platforms to service calls when provided', async () => {
      const platforms = ref(['LIGHTYEAR', 'TRADING212'])
      const { queryResult } = setupQuery(platforms)

      await vi.waitFor(() => !queryResult.isLoading.value, { timeout: 5000 })
      await flushPromises()

      expect(portfolioSummaryService.getHistorical).toHaveBeenCalledWith(0, 30, [
        'LIGHTYEAR',
        'TRADING212',
      ])
      expect(portfolioSummaryService.getCurrent).toHaveBeenCalledWith(['LIGHTYEAR', 'TRADING212'])
    })

    it('should not pass platforms when array is empty', async () => {
      const platforms = ref<string[]>([])
      const { queryResult } = setupQuery(platforms)

      await vi.waitFor(() => !queryResult.isLoading.value, { timeout: 5000 })
      await flushPromises()

      expect(portfolioSummaryService.getHistorical).toHaveBeenCalledWith(0, 30, undefined)
      expect(portfolioSummaryService.getCurrent).toHaveBeenCalledWith(undefined)
    })
  })

  describe('infinite loading', () => {
    it('should handle pagination state', async () => {
      const { queryResult } = setupQuery()
      await vi.waitFor(() => !queryResult.isLoading.value, { timeout: 5000 })

      expect(queryResult.fetchSummaries).toBeDefined()
      expect(typeof queryResult.fetchSummaries).toBe('function')
    })

    it('should indicate when more data is available based on pages', async () => {
      vi.mocked(portfolioSummaryService.getHistorical).mockResolvedValue({
        ...mockPage,
        totalPages: 5,
        number: 0,
      })

      const { queryResult } = setupQuery()
      await vi.waitFor(() => !queryResult.isLoading.value, { timeout: 5000 })
      await flushPromises()

      await vi.waitFor(
        () => {
          return queryResult.hasMoreData.value !== undefined
        },
        { timeout: 5000 }
      )
    })

    it('should finish a running refresh of the past days before asking for older ones', async () => {
      const { queryResult, queryClient } = setupQuery()
      await flushPromises()
      const missed = createPortfolioSummaryDto({ date: '2023-12-28' })
      const refreshed = { ...mockPage, content: [missed] }
      vi.mocked(portfolioSummaryService.getHistorical).mockResolvedValueOnce(refreshed)

      queryClient.refetchQueries({ queryKey: ['portfolio-summary', 'historical'] })
      queryResult.fetchSummaries()
      await flushPromises()

      expect(queryResult.summaries.value).toContainEqual(missed)
    })

    it('should combine loading states correctly', async () => {
      vi.mocked(portfolioSummaryService.getHistorical).mockImplementation(
        () => new Promise(() => {})
      )

      const { queryResult } = setupQuery()
      expect(queryResult.isLoading.value).toBe(true)
    })
  })

  describe('chart series', () => {
    it('should request the default range when none is provided', async () => {
      const { queryResult } = setupQuery()

      await vi.waitFor(() => !queryResult.isLoading.value, { timeout: 5000 })
      await flushPromises()

      expect(portfolioSummaryService.getSeries).toHaveBeenCalledWith('1M', undefined)
    })

    it('should request the selected range with the selected platforms', async () => {
      const platforms = ref(['LIGHTYEAR'])
      const range = ref(TimeRange.ONE_YEAR)
      const { queryResult } = setupQuery(platforms, range)

      await vi.waitFor(() => !queryResult.isLoading.value, { timeout: 5000 })
      await flushPromises()

      expect(portfolioSummaryService.getSeries).toHaveBeenCalledWith('1Y', ['LIGHTYEAR'])
    })

    it('should refetch when the range changes', async () => {
      const range = ref(TimeRange.SIX_MONTHS)
      const { queryResult } = setupQuery(undefined, range)

      await vi.waitFor(() => !queryResult.isLoading.value, { timeout: 5000 })
      await flushPromises()

      range.value = TimeRange.MAX
      await flushPromises()

      await vi.waitFor(
        () => expect(portfolioSummaryService.getSeries).toHaveBeenCalledWith('MAX', undefined),
        { timeout: 5000 }
      )
    })

    it('should ask for the chart series again when the day changes', async () => {
      const { queryClient } = setupQuery(undefined, ref(TimeRange.ONE_DAY))
      await flushPromises()
      vi.mocked(portfolioSummaryService.getSeries).mockClear()
      vi.mocked(portfolioSummaryService.getCurrent).mockResolvedValue({
        ...mockCurrentSummary,
        date: '2024-01-01',
      })

      await queryClient.invalidateQueries({ queryKey: ['portfolio-summary', 'current'] })
      await flushPromises()

      expect(portfolioSummaryService.getSeries).toHaveBeenCalledWith('1D', undefined)
    })

    it('should keep the last figures until the series of other platforms arrives', async () => {
      const platforms = ref(['LHV'])
      const { queryResult } = setupQuery(platforms)
      await flushPromises()
      const last = queryResult.performanceSummaries.value
      vi.mocked(portfolioSummaryService.getSeries).mockReturnValue(new Promise(() => {}))
      vi.mocked(portfolioSummaryService.getCurrent).mockResolvedValue({
        ...mockCurrentSummary,
        totalValue: 5,
      })
      platforms.value = ['TREZOR']
      await flushPromises()

      expect(queryResult.performanceSummaries.value).toEqual(last)
    })

    it('should tag the range change with the range it belongs to', async () => {
      const range = ref(TimeRange.ONE_YEAR)
      const { queryResult } = setupQuery(undefined, range)

      await vi.waitFor(() => expect(queryResult.rangeChange.value?.range).toBe('1Y'), {
        timeout: 5000,
      })
    })

    it('should tag the range change with the platforms it belongs to', async () => {
      const platforms = ref(['Lightyear', 'Lightyear Business'])
      const { queryResult } = setupQuery(platforms)

      await vi.waitFor(
        () => expect(queryResult.rangeChange.value?.platforms).toBe('Lightyear,Lightyear Business'),
        { timeout: 5000 }
      )
    })

    it('should keep the previous range tag while the next range is still loading', async () => {
      const range = ref(TimeRange.ONE_YEAR)
      const { queryResult } = setupQuery(undefined, range)

      await vi.waitFor(() => expect(queryResult.rangeChange.value?.range).toBe('1Y'), {
        timeout: 5000,
      })

      vi.mocked(portfolioSummaryService.getRangeChange).mockImplementation(
        () => new Promise(() => {})
      )
      range.value = TimeRange.ONE_WEEK
      await flushPromises()

      expect(queryResult.rangeChange.value?.range).toBe('1Y')
    })

    it('should merge the current summary into the chart series', async () => {
      const { queryResult } = setupQuery()

      await vi.waitFor(() => !queryResult.isLoading.value, { timeout: 5000 })
      await flushPromises()

      await vi.waitFor(() => queryResult.chartSummaries.value.length === 3, { timeout: 5000 })

      expect(queryResult.chartSummaries.value.map(s => s.date)).toContain('2023-12-31')
    })

    it('should expose both benchmark series for the selected range', async () => {
      vi.mocked(portfolioSummaryService.getBenchmark).mockImplementation((_, index) =>
        Promise.resolve(
          index === BenchmarkIndex.SP500
            ? [{ date: '2023-12-29', price: 101.5 }]
            : [{ date: '2023-12-29', price: 88.2 }]
        )
      )
      localStorage.setItem(STORAGE_KEYS.SUMMARY_CHART_MODE, 'sp500,vwce')
      const { queryResult } = setupQuery(undefined, ref(TimeRange.ONE_YEAR))

      await vi.waitFor(() => expect(queryResult.benchmarks.value).toHaveLength(2), {
        timeout: 5000,
      })

      const [sp500, vwce] = queryResult.benchmarks.value
      expect(sp500.points[0].price).toBe(101.5)
      expect(vwce.points[0].price).toBe(88.2)
      expect(portfolioSummaryService.getBenchmark).toHaveBeenCalledWith('1Y', BenchmarkIndex.SP500)
      expect(portfolioSummaryService.getBenchmark).toHaveBeenCalledWith('1Y', BenchmarkIndex.VWCE)
    })

    it('should leave out a benchmark that is loaded but not selected', async () => {
      vi.mocked(portfolioSummaryService.getBenchmark).mockResolvedValue([
        { date: '2023-12-29', price: 101.5 },
      ])
      localStorage.setItem(STORAGE_KEYS.SUMMARY_CHART_MODE, 'vwce')
      const { queryResult } = setupQuery()
      await flushPromises()

      expect(queryResult.benchmarks.value.map(({ key }) => key)).toEqual(['vwce'])
    })

    it('should fetch benchmark series while only a subset of platforms is selected', async () => {
      const { queryResult } = setupQuery(ref(['LIGHTYEAR']), ref(TimeRange.ONE_YEAR))
      queryResult.loadBenchmarks()

      await vi.waitFor(
        () =>
          expect(portfolioSummaryService.getBenchmark).toHaveBeenCalledWith(
            '1Y',
            BenchmarkIndex.SP500
          ),
        { timeout: 5000 }
      )
    })

    it('should not ask for a benchmark while none is selected', async () => {
      setupQuery()

      await flushPromises()

      expect(portfolioSummaryService.getBenchmark).not.toHaveBeenCalled()
    })

    it('should ask for the benchmarks at once when one is selected', async () => {
      localStorage.setItem(STORAGE_KEYS.SUMMARY_CHART_MODE, 'sp500')
      setupQuery()

      await flushPromises()

      expect(portfolioSummaryService.getBenchmark).toHaveBeenCalledTimes(2)
    })

    it('should open the intraday chart series with the daily summary the range starts from', async () => {
      vi.mocked(portfolioSummaryService.getIntraday).mockResolvedValue(mockIntradayPoints)
      const { queryResult } = setupQuery(undefined, ref(TimeRange.ONE_DAY))

      await vi.waitFor(() => expect(queryResult.chartSummaries.value).toHaveLength(3), {
        timeout: 5000,
      })

      expect(queryResult.chartSummaries.value).toEqual([
        mockHistoricalSummaries[0],
        ...mockIntradayPoints,
      ])
    })

    it('should keep the performance series daily while the chart series is intraday', async () => {
      vi.mocked(portfolioSummaryService.getIntraday).mockResolvedValue(mockIntradayPoints)
      const { queryResult } = setupQuery(undefined, ref(TimeRange.ONE_DAY))

      await vi.waitFor(() => expect(queryResult.chartSummaries.value).toHaveLength(3), {
        timeout: 5000,
      })

      expect(queryResult.performanceSummaries.value.map(s => s.date)).toEqual([
        '2023-12-29',
        '2023-12-30',
        '2023-12-31',
      ])
    })

    it('should fall back to the daily series when a single intraday point cannot draw a line', async () => {
      vi.mocked(portfolioSummaryService.getIntraday).mockResolvedValue([mockIntradayPoints[0]])
      const { queryResult } = setupQuery(undefined, ref(TimeRange.ONE_DAY))

      await vi.waitFor(() => expect(queryResult.chartSummaries.value).toHaveLength(3), {
        timeout: 5000,
      })

      expect(queryResult.chartSummaries.value.map(s => s.date)).toEqual([
        '2023-12-29',
        '2023-12-30',
        '2023-12-31',
      ])
    })

    it('should fall back to the daily series when no intraday points exist', async () => {
      const { queryResult } = setupQuery(undefined, ref(TimeRange.ONE_DAY))

      await vi.waitFor(() => expect(portfolioSummaryService.getIntraday).toHaveBeenCalled(), {
        timeout: 5000,
      })
      await vi.waitFor(() => expect(queryResult.chartSummaries.value).toHaveLength(3), {
        timeout: 5000,
      })

      expect(queryResult.chartSummaries.value.map(s => s.date)).toEqual([
        '2023-12-29',
        '2023-12-30',
        '2023-12-31',
      ])
    })

    it('should request intraday points with the selected platforms', async () => {
      setupQuery(ref(['LIGHTYEAR']), ref(TimeRange.THREE_DAYS))

      await vi.waitFor(
        () => expect(portfolioSummaryService.getIntraday).toHaveBeenCalledWith('3D', ['LIGHTYEAR']),
        { timeout: 5000 }
      )
    })

    it('should request and render intraday points for one week', async () => {
      vi.mocked(portfolioSummaryService.getIntraday).mockResolvedValue(mockIntradayPoints)
      const { queryResult } = setupQuery(undefined, ref(TimeRange.ONE_WEEK))

      await vi.waitFor(() => expect(queryResult.chartSummaries.value).toHaveLength(3), {
        timeout: 5000,
      })

      expect(portfolioSummaryService.getIntraday).toHaveBeenCalledWith('1W', undefined)
      expect(queryResult.chartSummaries.value).toEqual([
        mockHistoricalSummaries[0],
        ...mockIntradayPoints,
      ])
    })

    it('should not request intraday points for ranges wider than one week', async () => {
      const { queryResult } = setupQuery(undefined, ref(TimeRange.ONE_MONTH))

      await vi.waitFor(() => expect(queryResult.chartSummaries.value).toHaveLength(3), {
        timeout: 5000,
      })

      expect(portfolioSummaryService.getIntraday).not.toHaveBeenCalled()
    })

    it('should stay range loading while the intraday points still belong to the previous platforms', async () => {
      vi.mocked(portfolioSummaryService.getIntraday).mockResolvedValue(mockIntradayPoints)
      const platforms = ref(['LIGHTYEAR'])
      const { queryResult } = setupQuery(platforms, ref(TimeRange.ONE_DAY))

      await vi.waitFor(() => expect(queryResult.isRangeLoading.value).toBe(false), {
        timeout: 5000,
      })

      vi.mocked(portfolioSummaryService.getIntraday).mockImplementation(() => new Promise(() => {}))
      platforms.value = ['TRADING212']

      await vi.waitFor(() => expect(queryResult.isRangeLoading.value).toBe(true), { timeout: 5000 })
    })

    it('should stop range loading after switching to a range that cannot have intraday points', async () => {
      vi.mocked(portfolioSummaryService.getIntraday).mockResolvedValue(mockIntradayPoints)
      const range = ref(TimeRange.ONE_DAY)
      const { queryResult } = setupQuery(undefined, range)

      await vi.waitFor(() => expect(queryResult.chartSummaries.value).toHaveLength(3), {
        timeout: 5000,
      })
      range.value = TimeRange.ONE_MONTH

      await vi.waitFor(() => expect(queryResult.isRangeLoading.value).toBe(false), {
        timeout: 5000,
      })
    })

    it('should drop intraday points after switching to a range without them', async () => {
      vi.mocked(portfolioSummaryService.getIntraday).mockResolvedValue(mockIntradayPoints)
      const range = ref(TimeRange.ONE_DAY)
      const { queryResult } = setupQuery(undefined, range)

      await vi.waitFor(() => expect(queryResult.chartSummaries.value).toHaveLength(3), {
        timeout: 5000,
      })
      range.value = TimeRange.ONE_MONTH
      await flushPromises()

      expect(queryResult.chartSummaries.value.map(s => s.date)).toEqual([
        '2023-12-29',
        '2023-12-30',
        '2023-12-31',
      ])
    })
  })
})
