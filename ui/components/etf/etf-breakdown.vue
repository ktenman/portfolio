<template>
  <div class="mx-auto mt-4 w-full max-w-app px-3">
    <div class="mb-6">
      <div class="flex flex-col gap-1">
        <div class="flex items-center gap-3">
          <h2 class="mb-0">ETF Breakdown</h2>
          <filter-toggle
            v-if="availableEtfs.length > 0"
            v-model="filtersOpen"
            :selected="selectedEtfs.length"
            :available="availableEtfs.length"
            :active="isFiltered"
          />
        </div>
        <etf-breakdown-header
          v-if="!isLoading"
          :selected-etfs="selectedEtfs"
          :available-etfs="availableEtfs"
        />
      </div>
      <div v-if="filtersOpen && availableEtfs.length > 0" class="etf-filter-container mt-3">
        <div class="etf-buttons">
          <span
            v-for="etf in availableEtfs"
            :key="etf"
            class="etf-chip"
            :class="{ reported: hasReport(etf) }"
          >
            <button
              class="etf-btn"
              :class="{ active: selectedEtfs.includes(etf) }"
              :title="instrumentBySymbol.get(etf)?.name ?? etf"
              @click="toggleEtf(etf)"
              type="button"
            >
              <currency-flag :currency="instrumentBySymbol.get(etf)?.fundCurrency" :size="14" />
              {{ formatTickerSymbol(etf) }}
            </button>
            <fund-report-popover
              v-if="hasReport(etf)"
              :name="instrumentBySymbol.get(etf)?.name ?? etf"
              :reports="fundReports"
            />
          </span>
          <span class="etf-separator"></span>
          <button class="etf-btn etf-btn-ghost" @click="toggleAllEtfs" type="button">
            {{ selectedEtfs.length === availableEtfs.length ? 'Clear All' : 'Select All' }}
          </button>
        </div>
      </div>
      <platform-filter
        v-if="filtersOpen && availablePlatforms.length > 1"
        class="mt-2"
        :available="availablePlatforms"
        :selected="selectedPlatforms"
        @toggle="togglePlatform"
        @toggle-all="toggleAllPlatforms"
      />
    </div>

    <div v-if="!isLoading && holdings.length > 0" class="charts-section mb-6">
      <etf-breakdown-chart
        :chart-data="activeChartData"
        :view="view"
        :benchmark-label="benchmarkLabel"
      >
        <template #actions>
          <div class="breakdown-toolbar">
            <div class="breakdown-tabs" role="group" aria-label="Breakdown dimension">
              <button
                v-for="tab in breakdownTabs"
                :key="tab.key"
                class="breakdown-tab"
                :class="{ active: activeTab === tab.key }"
                :aria-pressed="activeTab === tab.key"
                type="button"
                @click="activeTab = tab.key"
              >
                {{ tab.label }}
              </button>
            </div>
            <div class="breakdown-controls">
              <template v-if="!benchmarkUnavailable">
                <span class="platform-separator" aria-hidden="true"></span>
                <label class="compare-switch compare-toggle">
                  <input v-model="compare" type="checkbox" role="switch" class="compare-input" />
                  <span class="compare-track" aria-hidden="true"></span>
                  <span class="compare-label">
                    <span class="compare-prefix">vs</span>
                    {{ benchmarkLabel }}
                  </span>
                </label>
              </template>
              <view-switch v-model="view" />
            </div>
          </div>
        </template>
      </etf-breakdown-chart>
      <etf-breakdown-stats
        :total-value="totalValue"
        :unique-holdings="holdings.length"
        :weighted-ter="weightedMetrics.ter"
        :weighted-annual-return="weightedMetrics.annualReturn"
        :currency-split="currencySplit"
      />
    </div>

    <div class="search-container mb-4">
      <search-input
        v-model="searchQuery"
        placeholder="Search by name, ticker, sector, industry, or country..."
        label="Search ETF holdings"
      />
      <span v-if="searchQuery.trim() && !isLoading" class="search-results-count">
        {{ filteredHoldings.length }} of {{ holdings.length }} holdings
      </span>
    </div>

    <etf-breakdown-table
      :holdings="filteredHoldings"
      :is-loading="isLoading"
      :is-error="isError"
      :error-message="errorMessage"
      :selected-etfs="selectedEtfs"
      :selected-platforms="selectedPlatforms"
      :master-holdings="masterHoldings"
      :search-query="searchQuery"
    />
  </div>
</template>

<script lang="ts" setup>
import { ref, shallowRef, computed, watch } from 'vue'
import { useQueryClient, type QueryKey } from '@tanstack/vue-query'
import { useLocalStorage, useDebounceFn, refDebounced, whenever } from '@vueuse/core'
import { usePlatformFilter } from '../../composables/use-platform-filter'
import { useSetting } from '../../composables/use-setting'
import { etfBreakdownService, fundReportService, instrumentsService } from '../../services/api'
import {
  buildSectorChartData,
  buildIndustryChartData,
  buildCompanyChartData,
  buildCountryChartData,
  calculateWeightedMetrics,
} from '../../services/etf-chart-service'
import { TULEVA_SYMBOL } from '../../services/fund-allocation'
import {
  type BenchmarkHoldingDto,
  type EtfHoldingBreakdownDto,
  type FundReportDto,
  type InstrumentDto,
  SettingName,
} from '../../models/generated/domain-models'
import EtfBreakdownHeader from './etf-breakdown-header.vue'
import EtfBreakdownStats from './etf-breakdown-stats.vue'
import EtfBreakdownChart from './etf-breakdown-chart.vue'
import EtfBreakdownTable from './etf-breakdown-table.vue'
import FundReportPopover from './fund-report-popover.vue'
import CurrencyFlag from '../shared/currency-flag.vue'
import PlatformFilter from '../shared/platform-filter.vue'
import FilterToggle from '../shared/filter-toggle.vue'
import ViewSwitch from '../shared/view-switch.vue'
import SearchInput from '../shared/search-input.vue'
import type { BreakdownView } from '../../services/diversification-chart-service'
import { STALE_TIME, STORAGE_KEYS } from '../../constants'
import { BENCHMARK_SYMBOL } from '../../constants/benchmarks'
import { formatTickerSymbol } from '../../utils/ticker-symbol'

const holdings = shallowRef<EtfHoldingBreakdownDto[]>([])
const masterHoldings = shallowRef<EtfHoldingBreakdownDto[]>([])
const allInstruments = shallowRef<InstrumentDto[]>([])
const platformInstruments = shallowRef<InstrumentDto[]>([])
const instrumentBySymbol = computed(
  () => new Map(allInstruments.value.map(instrument => [instrument.symbol, instrument]))
)
const isLoading = ref(false)
const isError = ref(false)
const errorMessage = ref('')
const searchQuery = useLocalStorage<string>('portfolio_etf_search', '')
const debouncedSearchQuery = refDebounced(searchQuery, 200)

const splitNames = (lists: string[]) => {
  const names = lists.flatMap(list => list.split(',').map(name => name.trim()))
  return [...new Set(names)].filter(name => name !== '').sort()
}

const availablePlatforms = computed(() =>
  splitNames(masterHoldings.value.map(holding => holding.platforms))
)

const { selectedPlatforms, activePlatforms, togglePlatform, toggleAllPlatforms } =
  usePlatformFilter(SettingName.ETF_PLATFORMS, availablePlatforms)

const availableEtfs = computed(() =>
  splitNames(masterHoldings.value.map(holding => holding.inEtfs))
)

const {
  selectedPlatforms: selectedEtfs,
  activePlatforms: activeEtfs,
  togglePlatform: toggleEtf,
  toggleAllPlatforms: toggleAllEtfs,
} = usePlatformFilter(SettingName.ETF_FUNDS, availableEtfs)

const filtersOpen = useLocalStorage<boolean>(STORAGE_KEYS.ETF_FILTERS_OPEN, false)

const isFiltered = computed(
  () =>
    selectedEtfs.value.length !== availableEtfs.value.length ||
    selectedPlatforms.value.length !== availablePlatforms.value.length
)

const filteredHoldings = computed(() => {
  const query = (debouncedSearchQuery.value ?? '').toLowerCase().trim()
  if (!query) return holdings.value
  return holdings.value.filter(
    h =>
      h.holdingName.toLowerCase().includes(query) ||
      h.holdingTicker?.toLowerCase().includes(query) ||
      h.holdingSector?.toLowerCase().includes(query) ||
      h.holdingIndustry?.toLowerCase().includes(query) ||
      h.holdingCountryName?.toLowerCase().includes(query)
  )
})

const totalValue = computed(() => holdings.value.reduce((sum, h) => sum + h.totalValueEur, 0))

const breakdownTabs = [
  { key: 'sectors', label: 'Sectors', build: buildSectorChartData },
  { key: 'industries', label: 'Industries', build: buildIndustryChartData },
  { key: 'companies', label: 'Holdings', build: buildCompanyChartData },
  { key: 'countries', label: 'Countries', build: buildCountryChartData },
] as const

type BreakdownTab = (typeof breakdownTabs)[number]['key']

const activeTab = useSetting<BreakdownTab>(
  SettingName.ETF_BREAKDOWN_TAB,
  breakdownTabs.map(tab => tab.key)
)

const fundReports = shallowRef<FundReportDto[]>([])

const hasReport = (etf: string) => etf === TULEVA_SYMBOL && fundReports.value.length > 0

const view = useSetting<BreakdownView>(SettingName.ETF_BREAKDOWN_VIEW)

const benchmarkHoldings = shallowRef<BenchmarkHoldingDto[]>()

const benchmarkUnavailable = computed(() => benchmarkHoldings.value?.length === 0)

const compare = useSetting<boolean>(SettingName.BENCHMARK_COMPARE)

const comparedHoldings = computed(() => {
  const isOnlyBenchmarkCharted = holdings.value.every(
    holding => holding.inEtfs === BENCHMARK_SYMBOL
  )
  return compare.value && !isOnlyBenchmarkCharted ? benchmarkHoldings.value : []
})

const activeChartData = computed(() => {
  const { build } = breakdownTabs.find(tab => tab.key === activeTab.value) ?? breakdownTabs[0]
  return build(holdings.value, comparedHoldings.value, view.value)
})

const queryClient = useQueryClient()

const recent = <T,>(key: QueryKey, queryFn: () => Promise<T>) =>
  queryClient.fetchQuery({ queryKey: ['etf-breakdown', ...key], queryFn, staleTime: STALE_TIME })

const getBreakdown = (etfs?: string[], platforms?: string[]) =>
  recent(['holdings', etfs, platforms], () => etfBreakdownService.getBreakdown(etfs, platforms))

let latestBreakdown = 0

const loadBreakdown = async () => {
  const load = ++latestBreakdown
  isLoading.value = true
  isError.value = false

  try {
    const needsMaster = masterHoldings.value.length === 0
    const [filtered, master = filtered] = await Promise.all([
      getBreakdown(activeEtfs.value, activePlatforms.value),
      needsMaster && (activeEtfs.value || activePlatforms.value) ? getBreakdown() : undefined,
    ])
    if (needsMaster) masterHoldings.value = master
    if (load === latestBreakdown) holdings.value = filtered
  } catch (error) {
    if (load !== latestBreakdown) return
    holdings.value = []
    isError.value = true
    errorMessage.value = error instanceof Error ? error.message : 'Unknown error'
  } finally {
    if (load === latestBreakdown) isLoading.value = false
  }
}

const debouncedLoadBreakdown = useDebounceFn(loadBreakdown, 300)

watch(
  [activeEtfs, activePlatforms, selectedEtfs, selectedPlatforms],
  ([etfs, platforms], [oldEtfs, oldPlatforms]) => {
    const platformsChanged = platforms !== oldPlatforms
    if (isError.value || etfs !== oldEtfs || platformsChanged) debouncedLoadBreakdown()
    if (instrumentsFailed || platformsChanged) loadPlatformInstruments()
  }
)

const benchmarkLabel = formatTickerSymbol(BENCHMARK_SYMBOL)

const loadBenchmark = async () => {
  benchmarkHoldings.value = await recent(['benchmark'], () =>
    etfBreakdownService.getBenchmark(BENCHMARK_SYMBOL)
  ).catch(error => {
    console.error(`Failed to load the ${benchmarkLabel} benchmark:`, error)
    return []
  })
}

whenever(compare, loadBenchmark, { immediate: true, once: true })

const loadFundReports = async () => {
  fundReports.value = await recent(['reports'], () =>
    fundReportService.getReports(TULEVA_SYMBOL)
  ).catch(error => {
    console.error('Failed to load the Tuleva reports:', error)
    return []
  })
}

whenever(() => availableEtfs.value.includes(TULEVA_SYMBOL), loadFundReports)

const requestInstruments = async (platforms?: string[]) => {
  const response = await recent(['instruments', platforms], () =>
    instrumentsService.getAll(platforms)
  ).catch(() => null)
  if (response && !platforms) allInstruments.value = response.instruments
  return response
}

let latestInstruments = 0
let instrumentsFailed = false

const loadPlatformInstruments = async () => {
  const load = ++latestInstruments
  instrumentsFailed = false
  const response = await requestInstruments(activePlatforms.value)
  if (load !== latestInstruments) return
  instrumentsFailed = response === null
  platformInstruments.value = response?.instruments ?? []
}

const weightedMetrics = computed(() =>
  calculateWeightedMetrics(platformInstruments.value, selectedEtfs.value)
)

const currencySplit = computed(() => {
  const selected = new Set(selectedEtfs.value)
  const byCurrency = new Map<string, number>()
  for (const inst of platformInstruments.value) {
    if (!inst.fundCurrency) continue
    if (!selected.has(inst.symbol)) continue
    const value = inst.currentValue ?? 0
    if (value <= 0) continue
    byCurrency.set(inst.fundCurrency, (byCurrency.get(inst.fundCurrency) ?? 0) + value)
  }
  return Array.from(byCurrency.entries()).map(([currency, value]) => ({ currency, value }))
})

loadBreakdown()
loadPlatformInstruments().then(() => {
  if (instrumentsFailed) loadPlatformInstruments()
})
if (activePlatforms.value) requestInstruments()
</script>

<style scoped>
.etf-filter-container {
  display: flex;
  align-items: center;
  padding: 0;
  background: transparent;
}

.charts-section {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 1rem;
}

@media (min-width: 1024px) {
  .charts-section {
    grid-template-columns: minmax(0, 1fr) 17rem;
    align-items: start;
  }
}

.etf-buttons {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.375rem;
}

.etf-chip {
  display: inline-flex;
}

.etf-chip.reported {
  anchor-name: --fund-report;
}

.etf-chip.reported .etf-btn {
  border-right: 0;
  border-radius: var(--radius-container) 0 0 var(--radius-container);
}

.etf-separator {
  width: 1px;
  height: 1.25rem;
  background-color: var(--color-hairline-strong);
  display: inline-block;
}

.breakdown-toolbar,
.breakdown-tabs,
.breakdown-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem;
}

.breakdown-toolbar {
  width: 100%;
}

.breakdown-controls {
  margin-left: auto;
}

.breakdown-controls .platform-separator {
  margin: 0 0.25rem;
}

.breakdown-tab {
  padding: 0.3125rem 0.75rem;
  border: 1px solid transparent;
  border-radius: var(--radius-container);
  background: transparent;
  font-size: 0.8125rem;
  color: var(--color-ink-soft);
  cursor: pointer;
  white-space: nowrap;
}

.breakdown-tab:hover {
  background: var(--color-surface-hover);
  color: var(--color-ink);
}

.breakdown-tab.active {
  border-color: var(--color-brass);
  background: var(--color-brass-wash);
  color: var(--color-brass-deep);
}

.search-container {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.search-results-count {
  font-size: var(--text-label);
  color: var(--color-ink-muted);
  white-space: nowrap;
}

@media (max-width: 768px) {
  .etf-filter-container {
    flex-direction: column;
    align-items: flex-start;
    gap: 0.375rem;
  }

  .etf-buttons {
    width: 100%;
  }

  .etf-separator {
    display: none;
  }

  .search-container {
    flex-direction: column;
    align-items: flex-start;
    gap: 0.375rem;
  }

  .breakdown-tabs,
  .breakdown-controls {
    gap: 0.375rem;
  }

  .breakdown-tab {
    padding: 0.3125rem 0;
    border: 0;
    border-bottom: 0.125rem solid transparent;
    border-radius: 0;
    font-size: var(--text-label);
  }

  .breakdown-tab.active,
  .breakdown-tab:hover {
    background: transparent;
  }

  .compare-switch {
    gap: 0.25rem;
    padding-inline: 0.125rem;
    font-size: var(--text-label);
  }
}

@media (min-width: 576px) and (max-width: 768px) {
  .compare-prefix {
    display: none;
  }
}

@media (max-width: 575px) {
  .breakdown-toolbar {
    row-gap: 0.75rem;
  }

  .breakdown-tabs {
    flex-basis: 100%;
    justify-content: space-between;
    column-gap: 0.75rem;
    border-bottom: 1px solid var(--color-hairline);
  }

  .breakdown-tab {
    margin-bottom: -1px;
  }

  .breakdown-controls {
    flex-basis: 100%;
  }

  .breakdown-controls .view-switch {
    margin-left: auto;
  }
}

@media (min-width: 769px) {
  .etf-filter-container {
    align-items: center;
  }
}
</style>
