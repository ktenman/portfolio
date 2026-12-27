import { computed, type Ref } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import {
  BenchmarkIndex,
  BenchmarkPointDto,
  PortfolioSummaryDto,
  SettingName,
} from '../models/generated/domain-models'
import { buildPerformanceSeries } from '../services/benchmark-comparison'
import { sortSummariesByDateAsc } from '../services/summary-aggregator'
import { CHART_COLORS } from '../constants/chart-colors'
import { tallinnDay } from '../utils/iso-dates'
import { useSetting } from './use-setting'

export const BENCHMARKS = [
  { key: 'sp500', index: BenchmarkIndex.SP500, label: 'S&P 500', color: CHART_COLORS[1] },
  { key: 'vwce', index: BenchmarkIndex.VWCE, label: 'VWCE', color: CHART_COLORS[3] },
] as const

export type BenchmarkKey = (typeof BENCHMARKS)[number]['key']

export const CHART_LINES = [
  { key: 'totalValue', title: 'Total Value', label: 'Value', color: CHART_COLORS[0] },
  { key: 'earned', title: 'Earned', label: 'Earned', color: null },
  { key: 'totalProfit', title: 'Total Profit', label: 'Profit', color: CHART_COLORS[1] },
  { key: 'xirrAnnualReturn', title: 'XIRR Annual Return', label: 'XIRR', color: CHART_COLORS[3] },
  { key: 'earningsPerMonth', title: 'Earnings Per Month', label: 'EPM', color: CHART_COLORS[5] },
] as const

export interface RangeExtremes {
  low: number
  high: number
}

export interface ChartDataPoint {
  labels: string[]
  totalValues: number[]
  withoutEarnings: number[]
  profitValues: number[]
  xirrValues: number[]
  earningsValues: number[]
  extremes: RangeExtremes | null
  profitExtremes: RangeExtremes | null
}

export type ChartSummary = Pick<
  PortfolioSummaryDto,
  'date' | 'totalValue' | 'totalProfit' | 'xirrAnnualReturn' | 'earningsPerMonth'
>

const MAX_CHART_POINTS = 90
const MIN_EXTREME_POINTS = 3

function findExtremes(values: number[]): RangeExtremes | null {
  if (values.length < MIN_EXTREME_POINTS) return null
  const low = values.indexOf(Math.min(...values))
  const high = values.indexOf(Math.max(...values))
  return values[low] === values[high] ? null : { low, high }
}

function sampleIndices(summaries: ChartSummary[]): number[] {
  if (summaries.length <= MAX_CHART_POINTS) return summaries.map((_, index) => index)

  const step = (summaries.length - 1) / (MAX_CHART_POINTS - 1)
  const evenlySpaced = Array.from({ length: MAX_CHART_POINTS }, (_, i) => Math.round(i * step))
  const kept = [
    findExtremes(summaries.map(summary => summary.totalValue)),
    findExtremes(summaries.map(summary => summary.totalProfit)),
  ].flatMap(extremes => (extremes ? [extremes.low, extremes.high] : []))
  return [...new Set([...evenlySpaced, ...kept])].sort((a, b) => a - b)
}

function pick<T>(array: T[], indices: number[]): T[] {
  return indices.map(index => array[index])
}

export function usePortfolioChart(
  summaries: Ref<ChartSummary[]>,
  openingProfit?: () => number | undefined
) {
  const chronological = computed(() => sortSummariesByDateAsc(summaries.value))
  const openedWith = computed(() => openingProfit?.() ?? chronological.value[0].totalProfit)

  const processedChartData = computed<ChartDataPoint | null>(() => {
    if (summaries.value.length === 0) return null

    const sampledData = pick(chronological.value, sampleIndices(chronological.value))
    const totalValues = sampledData.map(item => item.totalValue)
    const profitValues = sampledData.map(item => item.totalProfit)
    const opening = openedWith.value
    const first = chronological.value.find(({ date }) => !date.includes('T'))
    const earned = ({ date, totalProfit }: ChartSummary) =>
      opening === first?.totalProfit && tallinnDay(date) <= first.date ? 0 : totalProfit - opening

    return {
      labels: sampledData.map(item => item.date),
      totalValues,
      withoutEarnings: sampledData.map(item => item.totalValue - earned(item)),
      profitValues,
      xirrValues: sampledData.map(item => item.xirrAnnualReturn * 100),
      earningsValues: sampledData.map(item => item.earningsPerMonth),
      extremes: findExtremes(totalValues),
      profitExtremes: findExtremes(profitValues),
    }
  })

  return {
    processedChartData,
  }
}

export interface ChartBenchmark {
  key: BenchmarkKey
  label: string
  color: string
  points: BenchmarkPointDto[]
}

export interface PerformanceBenchmark {
  key: BenchmarkKey
  label: string
  color: string
  values: (number | null)[]
}

export interface PerformanceChartData {
  labels: string[]
  portfolioValues: (number | null)[]
  benchmarks: PerformanceBenchmark[]
}

export function usePerformanceChart(
  summaries: Ref<PortfolioSummaryDto[]>,
  benchmarks: Ref<ChartBenchmark[]>
) {
  const performanceChartData = computed<PerformanceChartData | null>(() => {
    if (summaries.value.length === 0 || benchmarks.value.length === 0) return null

    const chronologicalSummaries = sortSummariesByDateAsc(summaries.value)
    const indices = sampleIndices(chronologicalSummaries)
    const series = buildPerformanceSeries(
      chronologicalSummaries,
      benchmarks.value.map(benchmark => benchmark.points)
    )

    return {
      labels: pick(chronologicalSummaries, indices).map(item => item.date),
      portfolioValues: pick(series.portfolioValues, indices),
      benchmarks: benchmarks.value.map((benchmark, i) => ({
        key: benchmark.key,
        label: benchmark.label,
        color: benchmark.color,
        values: pick(series.benchmarkValues[i], indices),
      })),
    }
  })

  return {
    performanceChartData,
  }
}

export function useBenchmarkSelection() {
  const stored = useSetting<string>(SettingName.SUMMARY_BENCHMARKS)

  return computed<BenchmarkKey[]>({
    get: () =>
      BENCHMARKS.filter(benchmark => stored.value.split(',').includes(benchmark.key)).map(
        benchmark => benchmark.key
      ),
    set: value => {
      stored.value = value.join(',')
    },
  })
}

export function useChartLines() {
  const hidden = useSetting<string[]>(SettingName.SUMMARY_HIDDEN_SERIES)
  const isCompact = useMediaQuery('(max-width: 768px)')

  const isShown = (key: string): boolean => {
    if (key === 'totalValue' && isCompact.value) return true
    if (key === 'earned' && !isShown('totalValue')) return false
    return !hidden.value.includes(key)
  }

  const toggle = (key: string) => {
    const brought = key === 'earned' ? ['earned', 'totalValue'] : [key]
    hidden.value = isShown(key)
      ? [...hidden.value, key]
      : hidden.value.filter(other => !brought.includes(other))
  }

  return { isCompact, isShown, toggle }
}
