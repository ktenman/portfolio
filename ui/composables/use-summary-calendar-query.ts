import { computed, ref, watch, watchEffect, type Ref } from 'vue'
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { portfolioSummaryService } from '../services/api'
import {
  mergeHistoricalWithCurrent,
  mergeSummariesByDate,
  sortSummariesByDateAsc,
} from '../services/summary-aggregator'
import { CALENDAR_RANGE, lacksDayBeforeLatest } from '../services/daily-profit-calendar'
import { STALE_TIME, REFETCH_INTERVALS } from '../constants'
import type { CalendarHistory } from './use-daily-profit-calendar'
import { TimeRange, type PortfolioSummaryDto } from '../models/generated/domain-models'

interface SummaryCalendarOptions {
  platformsKey: Readonly<Ref<string[]>>
  activePlatforms: Readonly<Ref<string[] | undefined>>
  currentSummary: Readonly<Ref<PortfolioSummaryDto | undefined>>
  isFullHistory: Readonly<Ref<boolean>>
}

export function useSummaryCalendarQuery({
  platformsKey,
  activePlatforms,
  currentSummary,
  isFullHistory,
}: SummaryCalendarOptions) {
  const calendarRefetchInterval = ref<number | false>(false)

  const {
    data: calendarSeries,
    isFetched: isCalendarFetched,
    isSuccess: isCalendarSuccess,
    error: calendarQueryError,
    refetch: refetchCalendar,
  } = useQuery({
    queryKey: ['portfolio-summary', 'daily-calendar', platformsKey],
    queryFn: () => portfolioSummaryService.getSeries(CALENDAR_RANGE, activePlatforms.value),
    refetchInterval: calendarRefetchInterval,
    staleTime: STALE_TIME,
    shallow: true,
  })

  const calendarError = ref<string | null>(null)

  watchEffect(() => {
    if (calendarQueryError.value) {
      calendarError.value = calendarQueryError.value.message
      return
    }
    if (isCalendarSuccess.value) calendarError.value = null
  })

  const mergedCalendarRows = computed(() =>
    mergeHistoricalWithCurrent(calendarSeries.value ?? [], currentSummary.value)
  )

  const queryClient = useQueryClient()
  const historyKey = ['portfolio-summary', 'daily-calendar-history', platformsKey]
  const isHistoryOutdated = () => !!queryClient.getQueryState(historyKey)?.isInvalidated
  const isHistoryRequested = ref(isHistoryOutdated())

  watch(
    platformsKey,
    () => {
      isHistoryRequested.value = isHistoryOutdated()
    },
    { flush: 'sync' }
  )

  const {
    data: calendarHistoryRows,
    isLoading: isLoadingCalendarHistory,
    error: calendarHistoryError,
    errorUpdateCount: calendarHistoryFailures,
    isFetching: isFetchingHistory,
    refetch: refetchHistory,
  } = useQuery({
    queryKey: historyKey,
    queryFn: () => portfolioSummaryService.getSeries(TimeRange.MAX, activePlatforms.value),
    enabled: computed(() => isHistoryRequested.value || isFullHistory.value),
    staleTime: Infinity,
    retry: 1,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    shallow: true,
  })

  watch(calendarHistoryFailures, () => {
    isHistoryRequested.value = false
  })

  const dailyCalendarRows = computed(() => {
    if (!isCalendarFetched.value) return undefined
    const rows = mergedCalendarRows.value
    const earliest = sortSummariesByDateAsc(rows)[0]?.date
    const older = (calendarHistoryRows.value ?? []).filter(row => !earliest || row.date < earliest)
    return [...older, ...rows]
  })

  const calendarHistory = computed<CalendarHistory>(() => {
    if (calendarHistoryRows.value) return 'loaded'
    return isLoadingCalendarHistory.value ? 'loading' : 'idle'
  })

  const loadCalendarHistory = () => {
    isHistoryRequested.value = true
  }

  const historyRows = computed(
    () =>
      calendarHistoryRows.value &&
      mergeSummariesByDate(calendarHistoryRows.value, mergedCalendarRows.value)
  )

  watchEffect(() => {
    calendarRefetchInterval.value = lacksDayBeforeLatest(mergedCalendarRows.value)
      ? REFETCH_INTERVALS.DAILY_CALENDAR
      : false
  })

  watch(
    () => currentSummary.value?.date,
    (date, previousDate) => {
      if (!date || !previousDate) return
      const options = { cancelRefetch: false }
      refetchCalendar(options)
      queryClient.invalidateQueries({ queryKey: ['portfolio-summary', 'series'] }, options)
    }
  )

  return {
    dailyCalendarRows,
    calendarHistory,
    loadCalendarHistory,
    calendarError,
    historyRows,
    historyError: calendarHistoryError,
    isFetchingHistory,
    retryHistory: () => refetchHistory({ cancelRefetch: false }),
  }
}
