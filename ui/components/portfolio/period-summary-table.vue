<template>
  <data-table
    :items="visibleItems"
    :columns="columns"
    key-field="period"
    :is-loading="model === undefined"
    :sortable="true"
    :sort-state="sortState"
    :on-sort="toggleSort"
  >
    <template #cell-period="{ item }">
      <span class="period-label">{{ item.label }}</span>
      <span v-if="item.coverage" class="period-coverage">{{ item.coverage }}</span>
      <span v-if="item.note" class="period-note">{{ item.note }}</span>
    </template>
    <template #cell-periodChange="{ item }">
      <span :class="getGainLossClass(item.periodChange)">
        {{ formatCurrencyWithSymbol(item.periodChange) }}
      </span>
      <template v-if="item.periodPercent === null">
        <span class="change-percentage">(—)</span>
        <span class="sr-only">percentage unavailable</span>
      </template>
      <span v-else class="change-percentage" :class="percentClass(item.periodPercent)">
        ({{ formatPeriodPercent(item.periodPercent) }})
      </span>
    </template>
  </data-table>
  <div v-if="shown < sortedItems.length" :key="shown" ref="more" aria-hidden="true" />
</template>

<script lang="ts" setup>
import { useIntersectionObserver } from '@vueuse/core'
import { computed, ref, useTemplateRef, watch } from 'vue'
import { useSortableTable } from '../../composables/use-sortable-table'
import { summaryValueColumns, totalValueColumn } from '../../config/table-columns'
import { formatPeriodPercent, percentClass, type PeriodProfit } from '../../services/period-profit'
import { formatCurrencyWithSymbol, getGainLossClass } from '../../utils/formatters'
import DataTable, { type ColumnDefinition } from '../shared/data-table.vue'

const props = defineProps<{ model: PeriodProfit | undefined }>()

const columns = computed((): ColumnDefinition[] => {
  const name = props.model?.unit.name ?? 'month'
  const label = name.charAt(0).toUpperCase() + name.slice(1)
  return [
    { key: 'period', label, class: name === 'year' ? 'min-[1440px]:min-w-34' : undefined },
    ...summaryValueColumns,
    { key: 'periodChange', label: `${label} Change`, class: 'text-right!' },
    totalValueColumn,
  ]
})

const items = computed(() =>
  (props.model?.periods ?? []).map(period => ({
    ...period.row,
    period: period.key,
    periodChange: period.change,
    periodPercent: period.percent,
    label: period.label,
    coverage: period.coverage,
    note: period.note,
  }))
)

const { sortedItems, sortState, toggleSort } = useSortableTable(items, 'period', 'desc')

const PAGE_SIZE = 30
const shown = ref(PAGE_SIZE)
const visibleItems = computed(() => sortedItems.value.slice(0, shown.value))

watch(
  () => props.model?.unit,
  () => {
    shown.value = PAGE_SIZE
  }
)

useIntersectionObserver(
  useTemplateRef<HTMLElement>('more'),
  entries => {
    if (entries.some(entry => entry.isIntersecting)) shown.value += PAGE_SIZE
  },
  { rootMargin: '0px 0px 100% 0px' }
)
</script>

<style scoped>
.period-coverage {
  margin-left: 0.375rem;
  color: var(--color-ink-soft);
}

.period-note {
  display: block;
  font-size: var(--text-xs);
  color: var(--color-notice);
}

.change-percentage {
  margin-left: 0.25rem;
  font-size: 0.85em;
}
</style>
