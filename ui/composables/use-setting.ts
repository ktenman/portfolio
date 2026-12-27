import { computed, ref, type WritableComputedRef } from 'vue'
import { useLocalStorage } from '@vueuse/core'
import { STORAGE_KEYS } from '../constants'
import { SettingName, TimeRange, type UserPreferenceDto } from '../models/generated/domain-models'
import { preferencesService } from '../services/api'

export const SETTINGS = {
  SUMMARY_PLATFORMS: { key: STORAGE_KEYS.SELECTED_SUMMARY_PLATFORMS, fallback: [] },
  SUMMARY_INTERVAL: { key: STORAGE_KEYS.SUMMARY_INTERVAL, fallback: 'daily' },
  SUMMARY_CHART_RANGE: { key: STORAGE_KEYS.SUMMARY_CHART_RANGE, fallback: TimeRange.ONE_MONTH },
  SUMMARY_BENCHMARKS: { key: STORAGE_KEYS.SUMMARY_CHART_MODE, fallback: '' },
  SUMMARY_HIDDEN_SERIES: {
    key: STORAGE_KEYS.SUMMARY_CHART_HIDDEN,
    fallback: ['totalProfit', 'xirrAnnualReturn', 'earningsPerMonth'],
  },
  TRANSACTION_PLATFORMS: { key: STORAGE_KEYS.SELECTED_TRANSACTION_PLATFORMS, fallback: [] },
  TRANSACTION_QUICK_DATE: { key: STORAGE_KEYS.SELECTED_QUICK_DATE, fallback: '' },
  TRANSACTION_FROM_DATE: { key: STORAGE_KEYS.TRANSACTIONS_FROM_DATE, fallback: '' },
  TRANSACTION_UNTIL_DATE: { key: STORAGE_KEYS.TRANSACTIONS_UNTIL_DATE, fallback: '' },
  INSTRUMENT_PLATFORMS: { key: STORAGE_KEYS.SELECTED_PLATFORMS, fallback: [] },
  INSTRUMENT_ACTIVE_ONLY: { key: STORAGE_KEYS.SHOW_ACTIVE_ONLY, fallback: true },
  PRICE_CHANGE_PERIOD: { key: STORAGE_KEYS.PRICE_CHANGE_PERIOD, fallback: TimeRange.ONE_DAY },
  ETF_FUNDS: { key: 'portfolio_selected_etfs', fallback: [] },
  ETF_PLATFORMS: { key: 'portfolio_etf_breakdown_platforms', fallback: [] },
  ETF_BREAKDOWN_TAB: { key: STORAGE_KEYS.ETF_BREAKDOWN_TAB, fallback: 'sectors' },
  ETF_BREAKDOWN_VIEW: { key: STORAGE_KEYS.ETF_BREAKDOWN_VIEW, fallback: 'donut' },
  DIVERSIFICATION_BREAKDOWN_TAB: {
    key: STORAGE_KEYS.DIVERSIFICATION_BREAKDOWN_TAB,
    fallback: 'industries',
  },
  DIVERSIFICATION_BREAKDOWN_VIEW: {
    key: STORAGE_KEYS.DIVERSIFICATION_BREAKDOWN_VIEW,
    fallback: 'bars',
  },
  BENCHMARK_COMPARE: { key: STORAGE_KEYS.BENCHMARK_COMPARE, fallback: true },
  CALCULATOR: {
    key: 'calculator-form',
    fallback: {
      initialWorth: 0,
      monthlyInvestment: 585,
      yearlyGrowthRate: 5,
      annualReturnRate: 7,
      years: 30,
      taxRate: 22,
    },
  },
  POFF_CITY: { key: 'poff-city', fallback: 'Tallinn' },
} satisfies Record<SettingName, { key: string; fallback: unknown }>

const OWNER = 'portfolio_settings_owner'
const UNSAVED = 'portfolio_settings_unsaved'
const NAMES = Object.values(SettingName)

export const isRecalling = ref(false)
export const isRecalled = ref(false)

const chosen = new Set<SettingName>()
const saving = new Map<SettingName, Promise<void>>()

const parse = (raw: string | null): unknown => {
  try {
    return JSON.parse(raw ?? '')
  } catch {
    return undefined
  }
}

const kind = (value: unknown) => (Array.isArray(value) ? 'array' : typeof value)

const fits = (name: SettingName, value: unknown) => kind(value) === kind(SETTINGS[name].fallback)

const readUnsaved = () => (parse(localStorage.getItem(UNSAVED)) ?? []) as SettingName[]

const setUnsaved = (name: SettingName, isUnsaved: boolean) => {
  const others = readUnsaved().filter(other => other !== name)
  localStorage.setItem(UNSAVED, JSON.stringify(isUnsaved ? [...others, name] : others))
}

const readLocal = (name: SettingName): unknown => {
  const { key, fallback } = SETTINGS[name]
  const raw = localStorage.getItem(key)
  return typeof fallback === 'string' ? raw : parse(raw)
}

export const writeLocal = (name: SettingName, value: unknown) => {
  const { key } = SETTINGS[name]
  const newValue = typeof value === 'string' ? value : (JSON.stringify(value) ?? null)
  if (newValue === null) localStorage.removeItem(key)
  else localStorage.setItem(key, newValue)
  window.dispatchEvent(new StorageEvent('storage', { key, newValue, storageArea: localStorage }))
}

function saveSetting(name: SettingName, value: unknown): void {
  chosen.add(name)
  setUnsaved(name, true)
  const turn: Promise<void> = (saving.get(name) ?? Promise.resolve())
    .then(() => preferencesService.saveSetting(name, value))
    .then(() => {
      if (saving.get(name) === turn) setUnsaved(name, false)
    })
    .catch(() => undefined)
  saving.set(name, turn)
}

export function rewriteSetting(name: SettingName, value: unknown): void {
  writeLocal(name, value)
  if (isRecalled.value) saveSetting(name, value)
}

export function useSetting<T>(name: SettingName, known?: readonly T[]): WritableComputedRef<T> {
  const fallback = structuredClone(SETTINGS[name].fallback) as T
  const local = useLocalStorage<T>(SETTINGS[name].key, fallback, { writeDefaults: false })
  return computed({
    get: () => (!known || known.includes(local.value) ? local.value : fallback),
    set: value => {
      local.value = value
      writeLocal(name, value)
      saveSetting(name, value)
    },
  })
}

window.addEventListener('storage', ({ isTrusted, key }) => {
  const name = NAMES.find(other => SETTINGS[other].key === key)
  if (isTrusted && name) chosen.add(name)
})

const forgetPreviousOwner = (owner: string) => {
  const previous = localStorage.getItem(OWNER)
  if (previous === null || previous === owner) return
  NAMES.filter(name => !chosen.has(name)).forEach(name => {
    writeLocal(name, undefined)
    setUnsaved(name, false)
  })
}

const recallSetting = (name: SettingName, saved: unknown) => {
  if (chosen.has(name)) return
  const isUnsaved = readUnsaved().includes(name)
  if (saved !== undefined && !isUnsaved) {
    if (fits(name, saved)) writeLocal(name, saved)
    return
  }
  const local = readLocal(name)
  const isDefault = JSON.stringify(local) === JSON.stringify(SETTINGS[name].fallback)
  if (fits(name, local) && (isUnsaved || !isDefault)) saveSetting(name, local)
}

export async function recallSettings(answer: Promise<UserPreferenceDto | null>): Promise<void> {
  isRecalling.value = true
  const saved = await answer
  isRecalling.value = false
  if (!saved?.settings) return
  forgetPreviousOwner(saved.owner)
  localStorage.setItem(OWNER, saved.owner)
  NAMES.forEach(name => recallSetting(name, saved.settings[name]))
  isRecalled.value = true
}
