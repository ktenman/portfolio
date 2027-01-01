<template>
  <div class="mx-auto mt-4 w-full max-w-app px-3">
    <portfolio-actions
      :is-loading="isLoading"
      :is-recalculating="isRecalculating"
      @recalculate="handleRecalculate"
    >
      <template #title-suffix>
        <filter-toggle
          v-if="availablePlatforms.length > 0"
          v-model="filtersOpen"
          :selected="selectedPlatforms.length"
          :available="availablePlatforms.length"
        />
      </template>
    </portfolio-actions>

    <platform-filter
      v-if="filtersOpen && availablePlatforms.length > 0"
      class="mb-6"
      :available="availablePlatforms"
      :selected="selectedPlatforms"
      @toggle="togglePlatform"
      @toggle-all="toggleAllPlatforms"
    />

    <div v-if="viewState === 'LOADING'">
      <skeleton-loader type="card" class="mb-6" />
      <skeleton-loader type="table" :rows="10" :columns="5" />
    </div>

    <AlertMessage v-else-if="viewState === 'ERROR'" variant="danger">
      {{ error }}
    </AlertMessage>

    <AlertMessage v-else-if="viewState === 'EMPTY'" variant="info">
      No portfolio summary data found.
    </AlertMessage>

    <template v-else>
      <AlertMessage v-if="error" variant="danger" class="mt-4">
        {{ error }}
      </AlertMessage>

      <AlertMessage
        v-if="showRecalculationMessage"
        variant="info"
        dismissible
        class="mt-4"
        @dismiss="recalculationMessage = ''"
      >
        {{ recalculationMessage }}
      </AlertMessage>

      <skeleton-loader v-if="selectedYear && isRangeLoading" type="text" :lines="2" class="mb-6" />
      <header v-else-if="headlineSummary" class="portfolio-headline mb-6 md-down:mb-2.5">
        <h1>
          <span :class="headlineFlashClass">
            <span>{{ headlineAmount[0] }}</span>
            <span class="headline-cents">{{ headlineAmount[1] }}</span>
          </span>
        </h1>
        <div class="headline-meta">
          <range-change-header
            v-if="rangeChange && (!selectedYear || (periodChange && !isRangeLoading))"
            :key="`${rangeChange.range}:${rangeChange.platforms}`"
            :amount="periodChange?.amount ?? rangeChange.changeAmount"
            :percent="periodChange?.percent ?? rangeChange.changePercent"
            :added="added"
            :range="rangeChange.range"
            :phrase="periodChange?.phrase"
          />
          <span v-if="headlineAsOf" class="headline-asof">as of {{ headlineAsOf }}</span>
        </div>
      </header>

      <div
        v-if="!yearHistoryFailed"
        class="relative not-md-down:aspect-[2.05] not-md-down:w-[80.8%] md-down:-mx-6 md-down:h-[min(75vw,26rem)] print:h-auto!"
      >
        <p
          v-if="selectedYear && !zoomedPerformanceSummaries.length && !isRangeLoading"
          class="grid h-full place-items-center"
        >
          No portfolio data for {{ selectedYear }}
        </p>
        <portfolio-chart
          v-else
          :key="chartKey"
          v-model:period="chartPeriod"
          :data="activeChartData"
          :added="isRangeMixed ? undefined : added"
          :today="latestDay"
          :back-label="backLabel"
          @zoom="zoomIn"
          @back="zoomOut"
        />
        <loading-veil v-if="isRangeLoading" message="Loading chart" />
      </div>

      <AlertMessage v-if="rangeError" variant="warning" class="mt-3">
        Could not load the {{ selectedYear ?? selectedRange }} chart range: {{ rangeError }}
      </AlertMessage>

      <div
        class="mt-3 mb-6 flex flex-wrap items-center justify-between gap-3 not-md-down:mb-10 not-md-down:w-[80.8%]"
        data-testid="chart-controls"
      >
        <button
          v-if="needsYearBack && !isRangeLoading"
          type="button"
          class="rounded-container border border-hairline-strong bg-surface px-3 py-1 text-label hover:bg-surface-hover"
          data-testid="period-back"
          @click="zoomOut"
        >
          Back to {{ backLabel }}
        </button>
        <chart-range-filter
          :selected="selectedYear ? TimeRange.MAX : selectedRange"
          @year="pickYear"
          :zoom-label="zoomLabel"
          @select="pickRange"
        />
        <chart-mode-toggle :comparing="performanceChartData !== null" @near="loadBenchmarks" />
      </div>

      <segmented-switch
        class="mb-3"
        label="Interval"
        :options="INTERVAL_OPTIONS"
        :selected="interval"
        :announcement="announcement"
        @select="choose"
      />

      <template v-if="view !== 'daily' && view !== 'pending'">
        <period-profit-calendar
          :key="`${view} ${selectedPlatforms.join()}`"
          :interval="view"
          :model="period"
          :error="historyError"
          :refreshing="isFetchingHistory"
          class="mb-2 md:mb-10"
          @retry="retryHistory"
        />
        <period-summary-table v-if="period !== null" :model="period" />
      </template>

      <div v-else class="relative" :aria-busy="view === 'pending' || undefined">
        <daily-profit-calendar
          :key="selectedPlatforms.join()"
          :rows="dailyCalendarRows"
          :error="calendarError"
          :history="calendarHistory"
          :inert="view === 'pending'"
          class="mb-2 md:mb-10"
          @load-history="loadCalendarHistory"
        />
        <daily-summary-table :summaries="reversedSummaries" :inert="view === 'pending'" />
        <loading-veil v-if="view === 'pending'" delayed :message="loading" />
      </div>

      <div v-if="isLoadingOlder && !isFullHistory" class="mt-4 text-center">
        <skeleton-loader type="text" :lines="2" />
      </div>
    </template>
  </div>
</template>

<script lang="ts" setup>
import { defineAsyncComponent, computed, h, ref, watch } from 'vue'
import { useInfiniteScroll, useLocalStorage, useWindowSize } from '@vueuse/core'
import { usePortfolioSummaryQuery } from '../composables/use-portfolio-summary-query'
import { usePortfolioChart, usePerformanceChart } from '../composables/use-portfolio-chart'
import { useConfirm } from '../composables/use-confirm'
import { usePlatformFilter } from '../composables/use-platform-filter'
import { useTransactionPlatforms } from '../composables/use-transaction-platforms'
import { SettingName, TimeRange } from '../models/generated/domain-models'
import { useChartRange } from '../composables/use-time-range'
import { useChartPeriod } from '../composables/use-chart-period'
import { formatDateToString } from '../composables/use-quick-dates'
import { useNumberTransition } from '../composables/use-number-transition'
import {
  INTERVAL_OPTIONS,
  PERIOD_INTERVALS,
  useStoredInterval,
  useSummaryInterval,
} from '../composables/use-summary-interval'
import { useFlashOnChange } from '../composables/use-flash-on-change'
import PortfolioActions from './portfolio/portfolio-actions.vue'
import ChartRangeFilter from './portfolio/chart-range-filter.vue'
import ChartModeToggle from './portfolio/chart-mode-toggle.vue'
import RangeChangeHeader from './portfolio/range-change-header.vue'
import DailyProfitCalendar from './portfolio/daily-profit-calendar.vue'
import DailySummaryTable from './portfolio/daily-summary-table.vue'
import PeriodProfitCalendar from './portfolio/period-profit-calendar.vue'
import PeriodSummaryTable from './portfolio/period-summary-table.vue'
import SegmentedSwitch from './shared/segmented-switch.vue'
import SkeletonLoader from './shared/skeleton-loader.vue'
import LoadingSpinner from './shared/loading-spinner.vue'
import LoadingVeil from './shared/loading-veil.vue'
import PlatformFilter from './shared/platform-filter.vue'
import FilterToggle from './shared/filter-toggle.vue'
import AlertMessage from './shared/alert-message.vue'
import { STORAGE_KEYS } from '../constants'
import { formatCurrencyWithSymbol, formatDate, splitCents } from '../utils/formatters'

const loadChart = () => import('./portfolio/portfolio-chart.vue')

const PortfolioChart = defineAsyncComponent({
  loader: loadChart,
  loadingComponent: () => h(LoadingSpinner, { class: 'h-full min-h-48' }),
  errorComponent: () =>
    h(
      AlertMessage,
      { variant: 'warning' },
      () => 'Could not load the chart. Refresh the page to try again.'
    ),
})

loadChart().catch(() => undefined)

type ViewState = 'LOADING' | 'ERROR' | 'EMPTY' | 'SUCCESS'

const {
  options: availablePlatforms,
  selectedPlatforms,
  togglePlatform,
  toggleAllPlatforms,
} = usePlatformFilter(SettingName.SUMMARY_PLATFORMS, useTransactionPlatforms().availablePlatforms)

const filtersOpen = useLocalStorage(STORAGE_KEYS.SUMMARY_FILTERS_OPEN, true)

const selectedRange = useChartRange()
const selectedYear = ref<number | null>(null)
const queryRange = computed(() => (selectedYear.value ? TimeRange.MAX : selectedRange.value))

const interval = useStoredInterval()
const isFullHistory = computed(() => interval.value !== 'daily')

const {
  summaries,
  chartSummaries,
  performanceSummaries,
  benchmarks,
  rangeChange,
  isRangeMixed,
  dailyCalendarRows,
  calendarHistory,
  loadCalendarHistory,
  reversedSummaries,
  isLoading,
  isLoadingError,
  isRecalculating,
  isRangeLoading,
  isSeriesLoadingError,
  error,
  rangeError,
  calendarError,
  historyRows,
  historyError,
  isFetchingHistory,
  retryHistory,
  recalculationMessage,
  recalculate,
  fetchSummaries,
  hasMoreData,
  loadBenchmarks,
} = usePortfolioSummaryQuery(selectedPlatforms, queryRange, isFullHistory)

const yearHistoryFailed = computed(() => selectedYear.value !== null && isSeriesLoadingError.value)

const {
  period: chartPeriod,
  yearEndSummary,
  yearOpeningProfit,
  needsYearBack,
  today: latestDay,
  chartSummaries: zoomedChartSummaries,
  performanceSummaries: zoomedPerformanceSummaries,
  change: periodChange,
  zoomLabel,
  backLabel,
  zoomIn,
  back: zoomOut,
  pick: pickRange,
  pickYear,
} = useChartPeriod(
  selectedRange,
  chartSummaries,
  computed(() => (yearHistoryFailed.value ? [] : performanceSummaries.value)),
  selectedYear
)

const SMALLEST_DEPOSIT = 1

const added = computed(() => {
  const amount = periodChange.value?.added ?? rangeChange.value?.addedAmount
  return amount && Math.abs(amount) < SMALLEST_DEPOSIT ? 0 : amount
})

const { processedChartData } = usePortfolioChart(zoomedChartSummaries, () => {
  if (zoomLabel.value) return yearOpeningProfit.value
  return isRangeMixed.value ? undefined : rangeChange.value?.openingProfit
})

const { performanceChartData } = usePerformanceChart(zoomedPerformanceSummaries, benchmarks)

const activeChartData = computed(() => performanceChartData.value ?? processedChartData.value)

const { confirm } = useConfirm()

const { width } = useWindowSize()
const resizeCount = ref(0)

watch(width, () => {
  resizeCount.value++
})

const chartKey = computed(() =>
  [resizeCount.value, ...benchmarks.value.map(benchmark => benchmark.key)].join('-')
)

const viewState = computed<ViewState>(() => {
  if (isLoading.value) return 'LOADING'
  if (isLoadingError.value) return 'ERROR'
  if (!summaries.value || summaries.value.length === 0) return 'EMPTY'
  return 'SUCCESS'
})

const showRecalculationMessage = computed(() => !!recalculationMessage.value)

const headlineSummary = computed(() => {
  if (!selectedYear.value) return reversedSummaries.value[0] ?? null
  return isRangeLoading.value ? null : yearEndSummary.value
})

const headlineValue = computed(() =>
  viewState.value === 'SUCCESS' ? (headlineSummary.value?.totalValue ?? null) : null
)
const headlineContext = computed(() => [selectedPlatforms.value, selectedYear.value])
const animatedHeadlineValue = useNumberTransition(headlineValue, headlineContext)
const headlineFlashClass = useFlashOnChange(headlineValue, headlineContext)
const headlineAmount = computed(() =>
  splitCents(formatCurrencyWithSymbol(animatedHeadlineValue.value))
)

const today = () => formatDateToString(new Date())

const headlineAsOf = computed(() => {
  const date = headlineSummary.value?.date
  if (!date || date === today()) return null
  return formatDate(`${date}T00:00:00`)
})

const period = computed(() =>
  interval.value === 'daily' || !historyRows.value
    ? undefined
    : PERIOD_INTERVALS[interval.value].build(historyRows.value, today())
)

const { view, announcement, choose, loading } = useSummaryInterval(interval, {
  model: period,
  error: historyError,
  platforms: selectedPlatforms,
})

const { isLoading: isLoadingOlder } = useInfiniteScroll(
  window,
  async () => {
    await fetchSummaries()
  },
  {
    distance: 100,
    canLoadMore: () => viewState.value === 'SUCCESS' && !isFullHistory.value && hasMoreData.value,
  }
)

const handleRecalculate = async () => {
  const shouldProceed = await confirm({
    title: 'Recalculate Portfolio Data',
    message:
      'This will delete all current summary data and recalculate it from scratch. This operation may take some time. Continue?',
    confirmText: 'Recalculate',
    cancelText: 'Cancel',
    variant: 'danger',
  })

  if (shouldProceed) {
    await recalculate()
  }
}
</script>

<style scoped>
.portfolio-headline h1 {
  margin: 0;
  line-height: 1.05;
}

.headline-cents {
  font-size: 0.5em;
  font-weight: 500;
  color: var(--color-ink-soft);
}

.headline-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.5rem 0.75rem;
  margin-top: 0.375rem;
}

.headline-asof {
  font-size: var(--text-sm);
  color: var(--color-ink-soft);
}
</style>
