import { computed, ref, shallowRef, watch } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { useDebounceFn, useEventListener, watchDebounced, watchImmediate } from '@vueuse/core'
import { utilityService } from '../services/api'
import { CalculationResult, SettingName } from '../models/generated/domain-models'
import { calculateProjection } from '../services/portfolio-growth-calculator'
import { SETTINGS, useSetting } from './use-setting'

const DEFAULTS = SETTINGS.CALCULATOR.fallback

export function useCalculator() {
  const saved = useSetting<typeof DEFAULTS>(SettingName.CALCULATOR)
  const form = ref({ ...DEFAULTS, ...saved.value })
  let hasUserModifiedAnnualReturn = false
  let initialAnnualReturnRate: number | undefined

  const {
    data: calculationResult,
    isLoading,
    refetch,
  } = useQuery<CalculationResult>({
    queryKey: ['calculationResult'],
    queryFn: utilityService.getCalculationResult,
  })

  const calculate = () =>
    calculateProjection({
      ...form.value,
      initialWorth: Number(form.value.initialWorth),
      monthlyInvestment: Number(form.value.monthlyInvestment),
    })

  const projection = shallowRef(calculate())

  const recalculate = () => {
    projection.value = calculate()
  }

  const fillInMedian = () => {
    if (!calculationResult.value || hasUserModifiedAnnualReturn) return
    if (form.value.annualReturnRate !== DEFAULTS.annualReturnRate) return
    form.value.annualReturnRate = calculationResult.value.median
    recalculate()
  }

  watch(saved, value => {
    Object.assign(form.value, { ...DEFAULTS, ...value })
    fillInMedian()
  })

  watchDebounced(form, recalculate, { debounce: 300, deep: true })

  watchImmediate(calculationResult, result => {
    initialAnnualReturnRate ??= result?.median
    fillInMedian()
  })

  const saveForm = () => {
    saved.value = { ...form.value }
  }

  const saveEdits = useDebounceFn(saveForm, 300)

  useEventListener('pagehide', () => saveEdits.flush())

  const edit = (field: string) => {
    if (field === 'annualReturnRate') hasUserModifiedAnnualReturn = true
    saveEdits()
  }

  const resetCalculator = async () => {
    hasUserModifiedAnnualReturn = false

    try {
      const result = await refetch()
      const freshData = result.data

      Object.assign(form.value, {
        ...DEFAULTS,
        annualReturnRate: initialAnnualReturnRate || freshData?.median || 7,
      })
    } catch (error) {
      console.error('Failed to fetch fresh data:', error)
      Object.assign(form.value, DEFAULTS)
    }
    saveForm()
  }

  return {
    form,
    isLoading,
    yearSummary: computed(() => projection.value.yearSummaries),
    portfolioData: computed(() => projection.value.portfolioData),
    calculationResult,
    resetCalculator,
    edit,
  }
}
