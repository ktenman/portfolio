import { computed, type ComputedRef, type WritableComputedRef } from 'vue'
import { SettingName } from '../models/generated/domain-models'
import { useSetting } from './use-setting'

export type QuickDatePreset =
  | 'today'
  | 'last7Days'
  | 'thisWeek'
  | 'lastWeek'
  | 'last30Days'
  | 'thisMonth'
  | 'lastMonth'
  | 'thisYear'
  | 'lastYear'
  | 'max'

export interface QuickDateOption {
  preset: QuickDatePreset
  label: string
}

export const QUICK_DATE_OPTIONS: QuickDateOption[] = [
  { preset: 'today', label: 'Today' },
  { preset: 'last7Days', label: 'Last 7 Days' },
  { preset: 'thisWeek', label: 'This Week' },
  { preset: 'lastWeek', label: 'Last Week' },
  { preset: 'last30Days', label: 'Last 30 Days' },
  { preset: 'thisMonth', label: 'This Month' },
  { preset: 'lastMonth', label: 'Last Month' },
  { preset: 'thisYear', label: 'This Year' },
  { preset: 'lastYear', label: 'Last Year' },
  { preset: 'max', label: 'MAX' },
]

export interface UseQuickDatesReturn {
  fromDate: WritableComputedRef<string>
  untilDate: WritableComputedRef<string>
  selectedQuickDate: ComputedRef<string>
  setQuickDate: (preset: QuickDatePreset) => void
  clearDates: () => void
}

export function formatDateToString(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function calculateDateRange(preset: QuickDatePreset): { from: Date; until: Date } | null {
  const today = new Date()

  switch (preset) {
    case 'max':
      return null

    case 'today':
      return { from: today, until: today }

    case 'last7Days': {
      const sevenDaysAgo = new Date(today)
      sevenDaysAgo.setDate(today.getDate() - 6)
      return { from: sevenDaysAgo, until: today }
    }

    case 'thisWeek': {
      const dayOfWeek = today.getDay()
      const monday = new Date(today)
      monday.setDate(today.getDate() - (dayOfWeek === 0 ? 6 : dayOfWeek - 1))
      const sunday = new Date(monday)
      sunday.setDate(monday.getDate() + 6)
      return { from: monday, until: sunday }
    }

    case 'lastWeek': {
      const dayOfWeek = today.getDay()
      const lastMonday = new Date(today)
      lastMonday.setDate(today.getDate() - (dayOfWeek === 0 ? 6 : dayOfWeek - 1) - 7)
      const lastSunday = new Date(lastMonday)
      lastSunday.setDate(lastMonday.getDate() + 6)
      return { from: lastMonday, until: lastSunday }
    }

    case 'last30Days': {
      const thirtyDaysAgo = new Date(today)
      thirtyDaysAgo.setDate(today.getDate() - 29)
      return { from: thirtyDaysAgo, until: today }
    }

    case 'thisMonth': {
      const firstDay = new Date(today.getFullYear(), today.getMonth(), 1)
      const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0)
      return { from: firstDay, until: lastDay }
    }

    case 'lastMonth': {
      const firstDay = new Date(today.getFullYear(), today.getMonth() - 1, 1)
      const lastDay = new Date(today.getFullYear(), today.getMonth(), 0)
      return { from: firstDay, until: lastDay }
    }

    case 'thisYear': {
      const firstDay = new Date(today.getFullYear(), 0, 1)
      const lastDay = new Date(today.getFullYear(), 11, 31)
      return { from: firstDay, until: lastDay }
    }

    case 'lastYear': {
      const firstDay = new Date(today.getFullYear() - 1, 0, 1)
      const lastDay = new Date(today.getFullYear() - 1, 11, 31)
      return { from: firstDay, until: lastDay }
    }
  }
}

export function getLabelForPreset(preset: QuickDatePreset): string {
  const option = QUICK_DATE_OPTIONS.find(o => o.preset === preset)
  return option?.label ?? ''
}

export function useQuickDates(): UseQuickDatesReturn {
  const storedFrom = useSetting<string>(SettingName.TRANSACTION_FROM_DATE)
  const storedUntil = useSetting<string>(SettingName.TRANSACTION_UNTIL_DATE)
  const label = useSetting<string>(SettingName.TRANSACTION_QUICK_DATE)

  const dates = computed(() => {
    const option = QUICK_DATE_OPTIONS.find(({ label: name }) => name === label.value)
    if (!option) return { from: storedFrom.value, until: storedUntil.value }
    const range = calculateDateRange(option.preset)
    if (!range) return { from: '', until: '' }
    return { from: formatDateToString(range.from), until: formatDateToString(range.until) }
  })

  const save = (from: string, until: string, quickDate: string) => {
    storedFrom.value = from
    storedUntil.value = until
    label.value = quickDate
  }

  return {
    fromDate: computed({
      get: () => dates.value.from,
      set: from => save(from, dates.value.until, ''),
    }),
    untilDate: computed({
      get: () => dates.value.until,
      set: until => save(dates.value.from, until, ''),
    }),
    selectedQuickDate: computed(() => label.value),
    setQuickDate: preset => save('', '', getLabelForPreset(preset)),
    clearDates: () => save('', '', ''),
  }
}
