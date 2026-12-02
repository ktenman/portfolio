import { computed, ref, watch, type Ref, type WritableComputedRef } from 'vue'
import { useLocalStorage } from '@vueuse/core'
import { STORAGE_KEYS } from '../constants'
import type { PeriodProfit } from '../services/period-profit'
import { useToast } from './use-toast'

export type SummaryInterval = 'daily' | 'weekly' | 'monthly'

interface IntervalSource {
  model: Readonly<Ref<PeriodProfit | null | undefined>>
  error: Readonly<Ref<Error | null>>
  platforms: Readonly<Ref<string[]>>
}

export const INTERVAL_OPTIONS: { value: SummaryInterval; label: string }[] = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
]

const notEnough = (interval: string) =>
  `Not enough daily summary history to calculate ${interval} changes.`

export const PERIOD_INTERVALS = {
  weekly: { label: 'Weekly', units: 'weeks', notEnough: notEnough('weekly') },
  monthly: { label: 'Monthly', units: 'months', notEnough: notEnough('monthly') },
}

export type PeriodInterval = keyof typeof PERIOD_INTERVALS

export const useStoredInterval = (): WritableComputedRef<SummaryInterval> => {
  const stored = useLocalStorage<string>(STORAGE_KEYS.SUMMARY_INTERVAL, 'daily', {
    listenToStorageChanges: false,
  })
  return computed<SummaryInterval>({
    get: () => INTERVAL_OPTIONS.find(option => option.value === stored.value)?.value ?? 'daily',
    set: value => {
      stored.value = value
    },
  })
}

export const useSummaryInterval = (
  interval: WritableComputedRef<SummaryInterval>,
  { model, error, platforms }: IntervalSource
) => {
  const toast = useToast()
  const isPending = ref(false)
  const announcement = ref('')

  const period = computed(() =>
    interval.value === 'weekly' ? PERIOD_INTERVALS.weekly : PERIOD_INTERVALS.monthly
  )
  const loading = computed(() => `Loading ${period.value.units}`)

  const view = computed<SummaryInterval | 'pending'>(() => {
    if (interval.value === 'daily') return 'daily'
    return isPending.value && model.value === undefined ? 'pending' : interval.value
  })

  const choose = (next: SummaryInterval) => {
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
        : period.value.notEnough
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
