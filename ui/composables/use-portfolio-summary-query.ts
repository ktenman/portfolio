import { computed, ref, type Ref } from 'vue'
import {
  useQuery,
  useMutation,
  useQueryClient,
  useInfiniteQuery,
  keepPreviousData,
} from '@tanstack/vue-query'
import { portfolioSummaryService } from '../services/api'
import {
  mergeHistoricalWithCurrent,
  sortSummariesByDateAsc,
  flattenPages,
} from '../services/summary-aggregator'
import { useSummaryCalendarQuery } from './use-summary-calendar-query'
import { DEFAULT_CHART_RANGE } from './use-time-range'
import {
  BENCHMARKS,
  useBenchmarkSelection,
  type ChartBenchmark,
  type ChartSummary,
} from './use-portfolio-chart'
import { STALE_TIME } from '../constants'
import { type BenchmarkIndex, TimeRange } from '../models/generated/domain-models'

const INTRADAY_RANGES: TimeRange[] = [
  TimeRange.ONE_DAY,
  TimeRange.TWO_DAYS,
  TimeRange.THREE_DAYS,
  TimeRange.FOUR_DAYS,
  TimeRange.FIVE_DAYS,
  TimeRange.SIX_DAYS,
  TimeRange.ONE_WEEK,
]

const MIN_INTRADAY_POINTS = 2

export function usePortfolioSummaryQuery(
  selectedPlatforms?: Ref<string[]>,
  selectedRange?: Ref<TimeRange>,
  isFullHistory: Ref<boolean> = ref(false)
) {
  const queryClient = useQueryClient()
  const recalculationMessage = ref('')
  const pageSize = 30

  const platformsKey = computed(() => selectedPlatforms?.value ?? [])
  const activePlatforms = computed(() =>
    platformsKey.value.length > 0 ? platformsKey.value : undefined
  )
  const rangeKey = computed(() => selectedRange?.value ?? DEFAULT_CHART_RANGE)

  const {
    data: historicalData,
    fetchNextPage,
    hasNextPage,
    isLoading: isLoadingHistorical,
    isLoadingError,
    error: historicalError,
  } = useInfiniteQuery({
    queryKey: ['portfolio-summary', 'historical', platformsKey],
    queryFn: ({ pageParam = 0 }) =>
      portfolioSummaryService.getHistorical(pageParam, pageSize, activePlatforms.value),
    getNextPageParam: (lastPage, allPages) => {
      if (allPages.length < lastPage.totalPages) {
        return allPages.length
      }
      return undefined
    },
    initialPageParam: 0,
    staleTime: STALE_TIME,
  })

  const {
    data: currentSummary,
    isLoading: isLoadingCurrent,
    error: currentError,
  } = useQuery({
    queryKey: ['portfolio-summary', 'current', platformsKey],
    queryFn: () => portfolioSummaryService.getCurrent(activePlatforms.value),
  })

  const calendar = useSummaryCalendarQuery({
    platformsKey,
    activePlatforms,
    currentSummary,
    isFullHistory,
  })

  const {
    data: seriesData,
    isPending: isSeriesPending,
    isLoadingError: isSeriesLoadingError,
    isPlaceholderData: isSeriesStale,
    error: seriesError,
  } = useQuery({
    queryKey: ['portfolio-summary', 'series', platformsKey, rangeKey],
    queryFn: () => portfolioSummaryService.getSeries(rangeKey.value, activePlatforms.value),
    placeholderData: keepPreviousData,
    staleTime: STALE_TIME,
  })

  const isIntradayRange = computed(() => INTRADAY_RANGES.includes(rangeKey.value))

  const {
    data: intradayData,
    error: intradayError,
    isPlaceholderData: isIntradayStale,
  } = useQuery({
    queryKey: ['portfolio-summary', 'intraday', platformsKey, rangeKey],
    queryFn: () => portfolioSummaryService.getIntraday(rangeKey.value, activePlatforms.value),
    placeholderData: keepPreviousData,
    enabled: isIntradayRange,
  })

  const selectedBenchmarks = useBenchmarkSelection()
  const isBenchmarkNear = ref(false)
  const wantsBenchmarks = computed(
    () => isBenchmarkNear.value || selectedBenchmarks.value.length > 0
  )

  const benchmarkQuery = (index: BenchmarkIndex) =>
    useQuery({
      queryKey: ['portfolio-summary', 'benchmark', rangeKey, index],
      queryFn: () => portfolioSummaryService.getBenchmark(rangeKey.value, index),
      placeholderData: keepPreviousData,
      staleTime: STALE_TIME,
      enabled: wantsBenchmarks,
    })

  const benchmarkQueries = BENCHMARKS.map(benchmark => ({
    benchmark,
    query: benchmarkQuery(benchmark.index),
  }))

  const rangeChange = useQuery({
    queryKey: ['portfolio-summary', 'range-change', platformsKey, rangeKey],
    queryFn: async () => ({
      range: rangeKey.value,
      platforms: platformsKey.value.join(','),
      ...(await portfolioSummaryService.getRangeChange(rangeKey.value, activePlatforms.value)),
    }),
    placeholderData: keepPreviousData,
  })

  const isRangeLoading = computed(
    () =>
      isSeriesPending.value ||
      isSeriesStale.value ||
      (isIntradayRange.value && isIntradayStale.value)
  )

  const recalculateMutation = useMutation({
    mutationFn: portfolioSummaryService.recalculate,
    onSuccess: response => {
      recalculationMessage.value = response.message
      queryClient.invalidateQueries({ queryKey: ['portfolio-summary'] })
      queryClient.invalidateQueries({ queryKey: ['instruments'] })
    },
    onError: () => {
      recalculationMessage.value = 'Failed to recalculate summaries. Please try again later.'
    },
  })

  const summaries = computed(() => {
    const historicalSummaries = flattenPages(historicalData.value?.pages)
    return mergeHistoricalWithCurrent(historicalSummaries, currentSummary.value)
  })

  const performanceSummaries = computed<typeof summaries.value>(last =>
    last && isSeriesStale.value
      ? last
      : mergeHistoricalWithCurrent(seriesData.value ?? [], currentSummary.value)
  )

  const chartSummaries = computed<ChartSummary[]>(() => {
    const points = intradayData.value ?? []
    if (!isIntradayRange.value || points.length < MIN_INTRADAY_POINTS) {
      return performanceSummaries.value
    }
    return [...(seriesData.value?.slice(0, 1) ?? []), ...points]
  })

  const benchmarks = computed<ChartBenchmark[]>(() =>
    benchmarkQueries
      .map(({ benchmark, query }) => ({ ...benchmark, points: query.data.value ?? [] }))
      .filter(({ key, points }) => selectedBenchmarks.value.includes(key) && points.length > 0)
  )

  const sortedSummaries = computed(() => sortSummariesByDateAsc(summaries.value))

  const reversedSummaries = computed(() => [...sortedSummaries.value].reverse())

  const isLoading = computed(() => isLoadingHistorical.value || isLoadingCurrent.value)
  const error = computed(() => (historicalError.value ?? currentError.value)?.message || null)
  const rangeError = computed(
    () =>
      seriesError.value?.message ||
      rangeChange.error.value?.message ||
      intradayError.value?.message ||
      null
  )

  return {
    summaries,
    chartSummaries,
    performanceSummaries,
    benchmarks,
    rangeChange: rangeChange.data,
    isRangeMixed: computed(() => rangeChange.isPlaceholderData.value || isRangeLoading.value),
    ...calendar,
    sortedSummaries,
    reversedSummaries,
    isLoading,
    isLoadingError,
    isRangeLoading,
    isSeriesLoadingError,
    isRecalculating: recalculateMutation.isPending,
    error,
    rangeError,
    recalculationMessage,
    hasMoreData: computed(() => hasNextPage.value && !historicalError.value),
    fetchSummaries: () => fetchNextPage({ cancelRefetch: false }),
    loadBenchmarks: () => {
      isBenchmarkNear.value = true
    },
    recalculate: () => recalculateMutation.mutate(),
  }
}
