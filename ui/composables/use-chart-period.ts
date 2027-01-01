import { computed, ref, toRaw, watchEffect, type Ref } from 'vue'
import type { PortfolioSummaryDto, TimeRange } from '../models/generated/domain-models'
import type { ChartSummary } from './use-portfolio-chart'
import { sortSummariesByDateAsc } from '../services/summary-aggregator'
import {
  clampPeriod,
  describePeriod,
  periodChange,
  periodLabel,
  type ChartPeriod,
} from '../services/chart-period'

const boundsOf = (summaries: { date: string }[]): ChartPeriod | null => {
  const [first] = summaries
  return first ? { from: first.date, to: summaries[summaries.length - 1].date } : null
}

const within = (summaries: PortfolioSummaryDto[], window: ChartPeriod | null) =>
  window ? summaries.filter(({ date }) => date >= window.from && date <= window.to) : summaries

const covers = (period: ChartPeriod, bounds: ChartPeriod): boolean =>
  period.from <= bounds.from && period.to >= bounds.to

const clampTo = (period: ChartPeriod | null, bounds: ChartPeriod | null): ChartPeriod | null =>
  period && bounds ? clampPeriod(period, bounds) : null

export function useChartPeriod(
  range: Ref<TimeRange>,
  chartSummaries: Ref<ChartSummary[]>,
  performanceSummaries: Ref<PortfolioSummaryDto[]>,
  year: Ref<number | null> = ref(null)
) {
  const drawn = ref<ChartPeriod | null>(null)
  const pinned = ref<ChartPeriod | null>(null)

  const ordered = computed(() => sortSummariesByDateAsc(performanceSummaries.value).map(toRaw))
  const annual = computed(() => {
    if (!year.value) return ordered.value
    const start = `${year.value}-01-01`
    const days = within(ordered.value, { from: start, to: `${year.value}-12-31` })
    const opening = ordered.value[ordered.value.indexOf(days[0]) - 1]
    return opening && days.length ? [opening, ...days] : days
  })
  const loaded = computed(() => boundsOf(annual.value))
  const today = computed(() => ordered.value[ordered.value.length - 1]?.date ?? '')
  const zoom = computed(() => clampTo(pinned.value, loaded.value))
  const zoomedPerformance = computed(() => within(annual.value, zoom.value))
  const view = computed(() => boundsOf(zoomedPerformance.value))
  const period = computed({
    get: () => clampTo(drawn.value, view.value),
    set: (next: ChartPeriod | null) => {
      drawn.value = next
    },
  })

  watchEffect(() => {
    if (pinned.value && !zoom.value) pinned.value = null
  })

  watchEffect(() => {
    if (drawn.value && !period.value) drawn.value = null
  })

  const change = computed(() => {
    const shown = period.value ?? zoom.value
    if (!shown && year.value && loaded.value) {
      return { ...periodChange(annual.value, loaded.value), phrase: `in ${year.value}` }
    }
    if (!shown) return null
    return {
      ...periodChange(ordered.value, shown),
      phrase: describePeriod(shown, today.value),
    }
  })

  const zoomLabel = computed(() =>
    zoom.value ? periodLabel(zoom.value, today.value) : (year.value?.toString() ?? null)
  )
  const backLabel = computed(() =>
    zoom.value ? (year.value?.toString() ?? range.value) : year.value ? range.value : null
  )

  const zoomIn = () => {
    const picked = period.value
    const bounds = view.value
    drawn.value = null
    if (picked && bounds && !covers(picked, bounds)) pinned.value = picked
  }

  const back = () => {
    if (!pinned.value) year.value = null
    drawn.value = null
    pinned.value = null
  }

  const pickYear = (next: number) => {
    back()
    year.value = next
  }

  const pick = (next: TimeRange) => {
    back()
    year.value = null
    range.value = next
  }

  return {
    period,
    today,
    chartSummaries: computed(() =>
      year.value || change.value ? zoomedPerformance.value : chartSummaries.value
    ),
    performanceSummaries: zoomedPerformance,
    change,
    zoomLabel,
    backLabel,
    zoomIn,
    back,
    pickYear,
    pick,
  }
}
