<template>
  <div
    ref="grid"
    class="period-grid year-grid"
    :class="{ compact }"
    role="application"
    aria-label="Yearly profit chart"
    tabindex="0"
    :aria-describedby="selectedId"
    :inert="compact"
    @keydown="onKeydown"
    @pointerleave="emit('preview', null)"
  >
    <span class="zero-line" :style="{ left: share(-scale.low) }" aria-hidden="true" />
    <template v-for="{ year, slots: [slot] } in years" :key="year">
      <div v-if="slot?.kind === 'observed'" class="year-row cursor-pointer" v-bind="cellOf(slot)">
        <span class="text-ink-soft">{{ year }}</span>
        <span class="year-track">
          <span
            class="year-bar rounded-control"
            :class="STEP_CLASSES[slot.step]"
            :style="barOf(slot.change)"
          />
        </span>
        <span
          class="text-right font-medium"
          :class="[getGainLossClass(slot.change), { 'text-2xs': !compact }]"
        >
          {{ amountOf(slot.change) }}
        </span>
        <span class="text-right" :class="percentClass(slot.percent)">
          {{ formatPeriodChange(slot.percent) }}
        </span>
      </div>
      <div v-else-if="slot" class="year-row" role="img" :aria-label="slot.name" :title="slot.name">
        <span class="text-ink-soft">{{ year }}</span>
        <span class="year-track">
          <span
            class="year-bar w-10 rounded-control border border-dashed border-ink-faint"
            :style="{ left: share(-scale.low) }"
          />
        </span>
        <span class="col-start-4 text-right">—</span>
      </div>
    </template>
  </div>
</template>

<script lang="ts" setup>
import { computed } from 'vue'
import { usePeriodGrid } from '../../composables/use-period-selection'
import { STEP_CLASSES } from '../../services/change-steps'
import { formatPeriodChange, percentClass, type PeriodProfit } from '../../services/period-profit'
import type { PeriodYear } from '../../services/period-profit-years'
import { formatCurrencyChange, getGainLossClass, splitCents } from '../../utils/formatters'

const props = defineProps<{
  model: PeriodProfit
  years: PeriodYear[]
  selected: string
  previewed: string | null
  compact?: boolean
}>()

const emit = defineEmits<{ select: [key: string]; preview: [key: string | null] }>()

const { selectedId, cellOf, onKeydown } = usePeriodGrid(props, emit)

const scale = computed(() => {
  const changes = props.model.periods.map(({ change }) => change)
  return { low: Math.min(0, ...changes), high: Math.max(0, ...changes) }
})

const share = (amount: number) => `${(100 * amount) / (scale.value.high - scale.value.low || 1)}%`

const barOf = (change: number) =>
  change < 0
    ? { right: share(scale.value.high), width: share(-change) }
    : { left: share(-scale.value.low), width: share(change) }

const amountOf = (change: number) =>
  props.compact
    ? splitCents(formatCurrencyChange(Math.round(change)))[0]
    : formatCurrencyChange(change)
</script>

<style scoped src="./period-grid.css"></style>

<style scoped>
.year-grid {
  position: relative;
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  grid-auto-rows: 40px;
  gap: 3px 16px;
  white-space: nowrap;
}

.year-grid.compact {
  grid-auto-rows: 24px;
  gap: 4px 10px;
  margin-inline: 0;
}

.zero-line {
  position: absolute;
  grid-column: 2 / 3;
  inset-block: 0;
  width: 1px;
  background: var(--color-hairline-strong);
  pointer-events: none;
}

.year-row {
  display: grid;
  grid-template-columns: subgrid;
  grid-column: 1 / -1;
  align-items: center;
}

.year-track {
  position: relative;
  height: 100%;
}

.year-bar {
  position: absolute;
  inset-block: 0;
  min-width: 3px;
}

.selected .year-bar,
.previewed .year-bar {
  min-width: 7px;
  padding: 2px;
  background-clip: content-box;
  outline: 2px solid var(--color-brass-deep);
}

.previewed .year-bar {
  outline: 1.5px solid var(--color-ink-faint);
}
</style>
