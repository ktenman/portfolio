import { computed, ref, watch, type Ref } from 'vue'
import { SettingName } from '../models/generated/domain-models'
import { buildMonthlyProfit } from '../services/monthly-profit'
import type { PeriodProfit } from '../services/period-profit'
import { buildWeeklyProfit } from '../services/weekly-profit'
import { buildYearlyProfit } from '../services/yearly-profit'
import { useSetting } from './use-setting'
import { useToast } from './use-toast'

export type SummaryInterval = 'daily' | PeriodInterval

interface IntervalSource {
  model: Readonly<Ref<PeriodProfit | null | undefined>>
  error: Readonly<Ref<Error | null>>
  platforms: Readonly<Ref<string[]>>
}

export const INTERVAL_OPTIONS: { value: SummaryInterval; label: string }[] = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
]

const INTERVALS = INTERVAL_OPTIONS.map(option => option.value)

export const notEnough = (interval: string) =>
  `Not enough daily summary history to calculate ${interval} changes.`

export const PERIOD_INTERVALS = {
  weekly: { label: 'Weekly', units: 'weeks', build: buildWeeklyProfit },
  monthly: { label: 'Monthly', units: 'months', build: buildMonthlyProfit },
  yearly: { label: 'Yearly', units: 'years', build: buildYearlyProfit },
}

export type PeriodInterval = keyof typeof PERIOD_INTERVALS

export const useStoredInterval = (): Ref<SummaryInterval> => {
  const stored = useSetting(SettingName.SUMMARY_INTERVAL, INTERVALS)
  const interval = ref(stored.value)
  watch(stored, value => {
    interval.value = value
  })
  return interval
}

export const useSummaryInterval = (
  interval: Ref<SummaryInterval>,
  { model, error, platforms }: IntervalSource
) => {
  const toast = useToast()
  const stored = useSetting<string>(SettingName.SUMMARY_INTERVAL)
  const isPending = ref(false)
  const announcement = ref('')

  const period = computed(
    () => PERIOD_INTERVALS[interval.value === 'daily' ? 'monthly' : interval.value]
  )
  const loading = computed(() => `Loading ${period.value.units}`)

  const view = computed<SummaryInterval | 'pending'>(() => {
    if (interval.value === 'daily') return 'daily'
    return isPending.value && model.value === undefined ? 'pending' : interval.value
  })

  const choose = (next: SummaryInterval) => {
    stored.value = next
    if (next === interval.value) return
    announcement.value = ''
    interval.value = next
    isPending.value = next !== 'daily'
  }

  watch(
    () => (isPending.value ? model.value : undefined),
    current => {
      if (current === undefined) return
      isPending.value = false
      announcement.value = current
        ? `${period.value.label} profit ${current.span}`
        : notEnough(interval.value)
    }
  )

  watch(platforms, () => {
    isPending.value = false
  })

  watch(error, current => {
    if (!current || interval.value === 'daily' || model.value !== undefined) return
    const { label } = period.value
    isPending.value = false
    interval.value = 'daily'
    toast.error(`Could not load the ${label.toLowerCase()} history. Press ${label} to try again.`)
  })

  return { view, announcement, choose, loading }
}
