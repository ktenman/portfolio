import { ref, computed } from 'vue'
import type { Ref } from 'vue'
import { tryOnScopeDispose, useDebounceFn } from '@vueuse/core'
import { diversificationService } from '../services/api'
import { BENCHMARK_SYMBOL } from '../constants/benchmarks'
import { formatTickerSymbol } from '../utils/ticker-symbol'
import type { BreakdownItem } from '../services/diversification-chart-service'
import type {
  AllocationDto,
  DiversificationCalculatorResponseDto,
  EtfDetailDto,
} from '../models/generated/domain-models'
import type { AllocationInput } from '../components/diversification/types'

export const getErrorMessage = (e: unknown): string => {
  if (e instanceof Error) {
    if (e.message.includes('Network Error') || e.message.includes('fetch')) {
      return 'Unable to connect to the server. Please check your internet connection and try again.'
    }
    if (e.message.includes('timeout')) {
      return 'The request timed out. Please try again.'
    }
    if (e.message.includes('500') || e.message.includes('Internal Server Error')) {
      return 'A server error occurred. Please try again later.'
    }
    return e.message
  }
  return 'An unexpected error occurred. Please try again.'
}

export interface Breakdowns {
  sectors: BreakdownItem[]
  industries: BreakdownItem[]
  holdings: BreakdownItem[]
  countries: BreakdownItem[]
}

const toBreakdowns = (dto: DiversificationCalculatorResponseDto | null): Breakdowns => ({
  sectors: dto?.sectors.map(s => ({ label: s.sector, value: s.percentage })) ?? [],
  industries: dto?.industries.map(i => ({ label: i.industry, value: i.percentage })) ?? [],
  holdings: dto?.holdings.map(h => ({ label: h.name, value: h.percentage })) ?? [],
  countries:
    dto?.countries.map(c => ({
      label: c.countryName,
      value: c.percentage,
      code: c.countryCode ?? undefined,
    })) ?? [],
})

export function useDiversificationResult(
  allocations: Ref<AllocationInput[]>,
  availableEtfs: Ref<EtfDetailDto[]>
) {
  const result = ref<DiversificationCalculatorResponseDto | null>(null)
  const resultAllocations = ref<AllocationDto[]>([])
  const benchmark = ref<DiversificationCalculatorResponseDto | null>(null)
  const error = ref('')
  const isCalculating = ref(false)
  let benchmarkRequested = false

  const benchmarkEtf = computed(() => availableEtfs.value.find(e => e.symbol === BENCHMARK_SYMBOL))

  const benchmarkLabel = computed(
    () => benchmarkEtf.value && formatTickerSymbol(benchmarkEtf.value.symbol)
  )

  const loadBenchmark = async () => {
    const etf = benchmarkEtf.value
    if (!etf || benchmarkRequested) return
    benchmarkRequested = true
    try {
      benchmark.value = await diversificationService.calculate([
        { instrumentId: etf.instrumentId, percentage: 100 },
      ])
    } catch {
      benchmark.value = null
    }
  }

  const validAllocations = () => allocations.value.filter(a => a.instrumentId > 0 && a.value > 0)

  let latestCalculation = 0

  const calculateDiversification = async () => {
    const turn = ++latestCalculation
    const valid = validAllocations()
    isCalculating.value = valid.length > 0
    if (valid.length < 1) {
      result.value = null
      resultAllocations.value = []
      return
    }
    loadBenchmark()
    error.value = ''
    const snapshot = valid.map(a => ({ instrumentId: a.instrumentId, percentage: a.value }))
    try {
      const response = await diversificationService.calculate(snapshot)
      if (turn !== latestCalculation) return
      result.value = response
      resultAllocations.value = snapshot
    } catch (e) {
      if (turn !== latestCalculation) return
      error.value = getErrorMessage(e)
      result.value = null
      resultAllocations.value = []
    } finally {
      if (turn === latestCalculation) isCalculating.value = false
    }
  }

  const debouncedCalculate = useDebounceFn(calculateDiversification, 500)
  tryOnScopeDispose(debouncedCalculate.cancel)

  const breakdowns = computed(() => toBreakdowns(result.value))

  const onlyBenchmarkAllocated = computed(() => {
    const ids = validAllocations().map(a => a.instrumentId)
    return ids.length === 1 && ids[0] === benchmarkEtf.value?.instrumentId
  })

  const mappedBenchmark = computed(() =>
    benchmark.value === null ? null : toBreakdowns(benchmark.value)
  )

  const benchmarkBreakdowns = computed(() =>
    benchmarkEtf.value === undefined || onlyBenchmarkAllocated.value ? null : mappedBenchmark.value
  )

  return {
    result,
    resultAllocations,
    error,
    isCalculating,
    calculateDiversification,
    debouncedCalculate,
    breakdowns,
    benchmarkBreakdowns,
    benchmarkLabel,
  }
}
