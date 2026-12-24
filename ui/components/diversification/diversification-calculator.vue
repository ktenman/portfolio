<template>
  <div class="mx-auto mt-4 w-full max-w-app px-3">
    <div class="mb-6">
      <div class="flex flex-wrap items-center justify-between gap-4">
        <h2 class="mb-0">Diversification</h2>
        <div class="flex items-center gap-2">
          <span v-if="saveFailed" class="save-status text-loss">Save failed</span>
          <div
            v-if="lastUpdatedText"
            class="last-updated clickable"
            :class="{ refreshing: isRefreshing }"
            role="button"
            title="Click to refresh prices"
            @click="handlePriceRefresh"
          >
            {{ isRefreshing ? 'Refreshing...' : `Updated ${lastUpdatedText}` }}
          </div>
        </div>
      </div>
    </div>

    <AlertMessage v-if="loadFailed || !(isLoadingEtfs || etfList.length)" variant="danger">
      Failed to load data. Please try again.
    </AlertMessage>

    <div v-else-if="!isReady" class="py-6 text-center">
      <SpinnerRing class="text-signal-indigo" label="Loading..." />
    </div>

    <template v-else>
      <AllocationTable
        v-model:total-investment="totalInvestment"
        v-model:optimize-enabled="optimizeEnabled"
        v-model:buy-only-enabled="buyOnlyEnabled"
        v-model:action-display-mode="actionDisplayMode"
        :allocations="allocations"
        :available-etfs="etfList"
        :is-loading-portfolio="isLoadingPortfolio"
        :selected-platforms="selectedPlatforms"
        :available-platforms="availablePlatforms"
        :current-holdings-total="currentHoldingsTotal"
        class="mb-6"
        @update:allocation="updateAllocation"
        @update:total-investment="markDirty"
        @toggle-platform="togglePlatform"
        @toggle-all-platforms="toggleAllPlatforms"
        @update:optimize-enabled="markDirty"
        @update:buy-only-enabled="markDirty"
        @update:action-display-mode="markDirty"
        @add="addAllocation"
        @remove="removeAllocation"
        @clear="clearAllocations"
        @load-portfolio="loadFromPortfolio"
        @export="showExportDialog = true"
        @import="showImportDialog = true"
      />

      <div v-if="result" class="results-section">
        <DiversificationStats
          :weighted-ter="result.weightedTer"
          :weighted-annual-return="result.weightedAnnualReturn"
          :total-unique-holdings="result.totalUniqueHoldings"
          :top10-percentage="result.concentration.top10Percentage"
          :benchmark-label="benchmarkLabel"
          :active-share="activeShareValue"
          :currency-split="currencySplit"
        />

        <BreakdownPanel
          :allocations="resultAllocations"
          :breakdowns="breakdowns"
          :benchmark="benchmarkBreakdowns"
          :benchmark-label="benchmarkLabel"
        />
      </div>

      <div v-if="isCalculating" class="py-6 text-center">
        <SpinnerRing class="text-signal-indigo" label="Calculating..." />
      </div>

      <AlertMessage v-if="error" variant="danger" class="mt-4">
        {{ error }}
      </AlertMessage>
    </template>

    <ConfigDialog
      v-if="showExportDialog !== undefined"
      v-model="showExportDialog"
      mode="export"
      :config="currentConfig"
      :valid-etf-ids="validEtfIds"
      modal-id="exportConfigDialog"
    />

    <ConfigDialog
      v-if="showImportDialog !== undefined"
      v-model="showImportDialog"
      mode="import"
      :config="currentConfig"
      :valid-etf-ids="validEtfIds"
      modal-id="importConfigDialog"
      @import="onImportComplete"
    />
  </div>
</template>

<script lang="ts" setup>
import { ref, computed, shallowRef, defineAsyncComponent } from 'vue'
import { useIntervalFn, useNow, useLocalStorage, until, whenever } from '@vueuse/core'
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { useToast } from '../../composables/use-toast'
import { useDiversificationPlatforms } from '../../composables/use-diversification-platforms'
import { useDiversificationConfig } from '../../composables/use-diversification-config'
import {
  getErrorMessage,
  useDiversificationResult,
} from '../../composables/use-diversification-result'
import { diversificationService, instrumentsService } from '../../services/api'
import { activeShare } from '../../services/diversification-chart-service'
import { REFETCH_INTERVALS } from '../../constants'
import { formatRelativeTime } from '../../utils/formatters'
import { formatPlatformName } from '../../utils/platform-utils'
import AllocationTable from './allocation-table.vue'
import DiversificationStats from './diversification-stats.vue'
import BreakdownPanel from './breakdown-panel.vue'
import AlertMessage from '../shared/alert-message.vue'
import SpinnerRing from '../shared/spinner-ring.vue'
import { etfPortfolioValues } from '../../utils/etf-portfolio-value'
import type { AllocationInput, CachedState, ActionDisplayMode } from './types'

const ConfigDialog = defineAsyncComponent(() => import('./config-dialog.vue'))

const {
  data: availableEtfs,
  isLoading: isLoadingEtfs,
  dataUpdatedAt,
} = useQuery({
  queryKey: ['diversification-etfs'],
  queryFn: diversificationService.getAvailableEtfs,
  refetchInterval: REFETCH_INTERVALS.DIVERSIFICATION_ETFS,
  staleTime: REFETCH_INTERVALS.DIVERSIFICATION_ETFS,
})

const now = useNow({ scheduler: update => useIntervalFn(update, 60000) })
const lastUpdatedText = computed(() => {
  if (!dataUpdatedAt.value) return ''
  return formatRelativeTime(dataUpdatedAt.value, now.value.getTime())
})

const queryClient = useQueryClient()
const toast = useToast()
const isRefreshing = ref(false)

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

const handlePriceRefresh = async () => {
  if (isRefreshing.value) return
  isRefreshing.value = true
  try {
    await instrumentsService.refreshPrices()
    await sleep(3000)
    await queryClient.invalidateQueries({ queryKey: ['diversification-etfs'] })
    await queryClient.invalidateQueries({ queryKey: ['instruments'] })
    await syncCurrentValues()
    calculateDiversification()
    toast.success('Prices refreshed')
  } catch {
    toast.error('Failed to refresh prices')
  } finally {
    isRefreshing.value = false
  }
}

const allocations = ref<AllocationInput[]>([{ instrumentId: 0, value: 0 }])
const totalInvestment = ref<number>(0)
const optimizeEnabled = ref(false)
const buyOnlyEnabled = ref(false)
const actionDisplayMode = useLocalStorage<ActionDisplayMode>(
  'portfolio_action_display_mode',
  'units'
)
const availablePlatforms = ref<string[]>([])
const isLoadingPortfolio = ref(false)
const storedConfig = shallowRef<CachedState | null>()
const loadFailed = ref(false)
const showExportDialog = ref<boolean>()
const showImportDialog = ref<boolean>()

const etfList = computed(() => availableEtfs.value ?? [])

const {
  result,
  resultAllocations,
  error,
  isCalculating,
  calculateDiversification,
  debouncedCalculate,
  breakdowns,
  benchmarkBreakdowns,
  benchmarkLabel,
} = useDiversificationResult(allocations, etfList)

const loadPlatforms = async () => {
  try {
    const { instruments } = await instrumentsService.getAll()
    availablePlatforms.value = [...new Set(instruments.flatMap(i => i.platforms ?? []))].sort()
  } catch {
    availablePlatforms.value = []
  }
}

const platformsLoaded = loadPlatforms()

const validEtfIds = computed(() => new Set(etfList.value.map(e => e.instrumentId)))

const activeShareValue = computed(() =>
  benchmarkBreakdowns.value === null
    ? null
    : activeShare(breakdowns.value.holdings, benchmarkBreakdowns.value.holdings)
)

const currentHoldingsTotal = computed(() =>
  allocations.value.reduce((sum, a) => sum + (a.currentValue ?? 0), 0)
)

const {
  selectedPlatforms,
  togglePlatform,
  toggleAllPlatforms,
  withCurrentValue,
  rememberValues,
  syncCurrentValues,
  setPlatforms,
} = useDiversificationPlatforms({
  allocations,
  availablePlatforms,
  onChanged: () => markDirty(),
})

const currentConfig = computed(() => ({
  allocations: allocations.value,
  inputMode: 'percentage' as const,
  selectedPlatforms: selectedPlatforms.value,
  optimizeEnabled: optimizeEnabled.value,
  buyOnlyEnabled: buyOnlyEnabled.value,
  totalInvestment: totalInvestment.value,
  actionDisplayMode: actionDisplayMode.value,
}))

const { saveFailed, markDirty, loadConfig } = useDiversificationConfig(() => currentConfig.value)

const etfById = computed(() => new Map(etfList.value.map(e => [e.instrumentId, e])))

const currencySplit = computed(() => {
  const byCurrency = new Map<string, number>()
  for (const a of allocations.value) {
    if (a.instrumentId <= 0 || a.value <= 0) continue
    const etf = etfById.value.get(a.instrumentId)
    if (!etf?.fundCurrency) continue
    byCurrency.set(etf.fundCurrency, (byCurrency.get(etf.fundCurrency) ?? 0) + a.value)
  }
  return Array.from(byCurrency.entries()).map(([currency, value]) => ({ currency, value }))
})

const addAllocation = () => {
  allocations.value.push({ instrumentId: 0, value: 0 })
}

const removeAllocation = (index: number) => {
  if (allocations.value.length > 1) {
    allocations.value.splice(index, 1)
    onAllocationChange()
  }
}

const updateAllocation = (index: number, allocation: AllocationInput) => {
  allocations.value[index] = withCurrentValue(allocation)
  onAllocationChange()
}

const onAllocationChange = () => {
  markDirty()
  debouncedCalculate()
}

let latestFill = 0

const loadFromPortfolio = async (): Promise<void> => {
  const fill = ++latestFill
  isLoadingPortfolio.value = true
  error.value = ''
  try {
    const platforms = selectedPlatforms.value
    const response = await instrumentsService.getAll(platforms.length > 0 ? platforms : undefined)
    if (fill !== latestFill) return
    if (platforms !== selectedPlatforms.value) return await loadFromPortfolio()
    const portfolioEtfs = Array.from(
      etfPortfolioValues(etfList.value, response.instruments)
    ).filter(([, value]) => value > 0)
    if (portfolioEtfs.length === 0) {
      error.value =
        selectedPlatforms.value.length > 0
          ? `No ETFs found on ${selectedPlatforms.value.map(formatPlatformName).join(', ')}`
          : 'No ETFs found in your portfolio'
      return
    }
    rememberValues(response.instruments)
    const totalValue = portfolioEtfs.reduce((sum, [, value]) => sum + value, 0)
    allocations.value = portfolioEtfs.map(([instrumentId, value]) =>
      withCurrentValue({ instrumentId, value: Math.round((value / totalValue) * 1000) / 10 })
    )
    markDirty()
    calculateDiversification()
  } catch (e) {
    if (fill === latestFill) error.value = getErrorMessage(e)
  } finally {
    isLoadingPortfolio.value = false
  }
}

const clearAllocations = () => {
  latestFill++
  allocations.value = [{ instrumentId: 0, value: 0 }]
  calculateDiversification()
  markDirty()
}

const applyConfig = async (config: CachedState) => {
  optimizeEnabled.value = config.optimizeEnabled ?? false
  buyOnlyEnabled.value = config.buyOnlyEnabled ?? false
  totalInvestment.value = config.totalInvestment ?? 0
  actionDisplayMode.value = config.actionDisplayMode ?? 'units'
  calculateDiversification()
  await setPlatforms(config.selectedPlatforms ?? [])
}

const onImportComplete = async (data: CachedState) => {
  latestFill++
  allocations.value = data.allocations
  await applyConfig(data)
  markDirty()
}

const fundsListed = () => until(() => etfList.value.length > 0).toBe(true)

const loadStoredConfig = async () => {
  try {
    const config = await loadConfig().catch(() => fundsListed().then(loadConfig))
    if (!config) await platformsLoaded
    storedConfig.value = config ?? null
  } catch {
    loadFailed.value = true
  }
}

loadStoredConfig()

const isReady = computed(() => storedConfig.value !== undefined && etfList.value.length > 0)

whenever(
  isReady,
  () => {
    const config = storedConfig.value
    if (!config) return setPlatforms(availablePlatforms.value)
    const validAllocations = config.allocations.filter(
      a => a.instrumentId === 0 || validEtfIds.value.has(a.instrumentId)
    )
    const removed = config.allocations.length - validAllocations.length
    if (removed > 0) toast.warning(`${removed} ETF(s) were removed because they are not available`)
    if (validAllocations.length > 0) {
      allocations.value = validAllocations.map(a => ({
        instrumentId: Number(a.instrumentId),
        value: Number(a.value),
      }))
    }
    applyConfig(config)
  },
  { once: true }
)
</script>

<style scoped>
.last-updated {
  font-size: var(--text-label);
  color: var(--color-ink-muted);
  background: var(--color-surface-sunken);
  padding: 0.25rem 0.5rem;
  border-radius: 0.25rem;
  white-space: nowrap;
}

.last-updated.clickable {
  cursor: pointer;
  transition: all 0.15s ease;
}

.last-updated.clickable:hover {
  background: var(--color-hairline);
  color: var(--color-ink);
}

.last-updated.refreshing {
  color: var(--color-brass-deep);
  background: var(--color-brass-wash);
  pointer-events: none;
}

.save-status {
  font-size: var(--text-label);
  padding: 0.25rem 0.5rem;
  border-radius: 0.25rem;
  white-space: nowrap;
}
</style>
