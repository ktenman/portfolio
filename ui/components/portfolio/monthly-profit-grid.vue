<template>
  <div
    ref="grid"
    class="calendar-grid"
    role="application"
    aria-label="Monthly profit calendar"
    tabindex="0"
    :aria-describedby="selectedId"
    @keydown="onKeydown"
    @pointerleave="emit('preview', null)"
  >
    <span
      v-for="(month, index) in MONTHS"
      :key="month"
      class="axis-label column-label"
      :style="{ gridColumn: index + FIRST_MONTH_COLUMN }"
      aria-hidden="true"
    >
      {{ month }}
    </span>
    <span
      class="axis-label column-label total-label"
      :style="{ gridColumn: TOTAL_COLUMN }"
      aria-hidden="true"
    >
      Year
    </span>
    <template v-for="(year, row) in years" :key="year.year">
      <span
        class="axis-label year-label"
        :style="{ gridRow: row + FIRST_YEAR_ROW }"
        aria-hidden="true"
      >
        {{ year.year }}
      </span>
      <template v-for="(slot, index) in year.slots" :key="index">
        <span
          v-if="slot?.kind === 'observed'"
          class="month-cell selectable rounded-control"
          :class="[
            STEP_CLASSES[slot.step],
            {
              selected: slot.key === selected,
              previewed: slot.key === previewed && slot.key !== selected,
            },
          ]"
          :style="placeOf(row, index)"
          role="img"
          :aria-label="slot.name"
          :title="slot.name"
          v-bind="currentOf(slot.key)"
          @click="onClick(slot.key)"
          @pointerenter="onEnter(slot.key, $event)"
        >
          {{ formatMonthCell(slot.percent) }}
        </span>
        <span
          v-else-if="slot"
          class="rounded-control border border-dashed border-ink-faint"
          :style="placeOf(row, index)"
          role="img"
          :aria-label="slot.name"
          :title="slot.name"
        />
      </template>
      <span
        class="year-total"
        :class="percentClass(year.percent)"
        :style="{ gridRow: row + FIRST_YEAR_ROW, gridColumn: TOTAL_COLUMN }"
        role="img"
        :aria-label="year.name"
      >
        {{ year.text }}
      </span>
    </template>
  </div>
</template>

<script lang="ts" setup>
import { usePeriodGrid } from '../../composables/use-period-selection'
import { STEP_CLASSES } from '../../services/daily-profit-calendar'
import { formatMonthCell } from '../../services/monthly-profit'
import { percentClass, type PeriodProfit } from '../../services/period-profit'
import type { PeriodYear } from '../../services/period-profit-years'
import { MONTHS } from '../../utils/iso-dates'

const props = defineProps<{
  model: PeriodProfit
  years: PeriodYear[]
  selected: string
  previewed: string | null
}>()

const emit = defineEmits<{ select: [key: string]; preview: [key: string | null] }>()

const FIRST_MONTH_COLUMN = 2
const TOTAL_COLUMN = 14
const FIRST_YEAR_ROW = 2

const { selectedId, currentOf, onClick, onEnter, onKeydown } = usePeriodGrid(props, emit)

const placeOf = (row: number, index: number) => ({
  gridRow: row + FIRST_YEAR_ROW,
  gridColumn: index + FIRST_MONTH_COLUMN,
})
</script>

<style scoped src="./period-grid.css"></style>

<style scoped>
.calendar-grid {
  display: grid;
  grid-template-columns: auto repeat(12, minmax(0, 1fr)) auto;
  grid-template-rows: auto;
  grid-auto-rows: 40px;
  gap: 3px;
  margin-inline: 2px;
  border-radius: var(--radius-control);
  outline: none;
  font-size: var(--text-label);
  font-variant-numeric: tabular-nums;
  line-height: 1;
}

.calendar-grid:focus-visible {
  outline: 2px solid var(--color-brass);
  outline-offset: 4px;
}

.month-cell {
  display: grid;
  place-content: center;
  white-space: nowrap;
}

.selected,
.previewed {
  padding: 2px;
  background-clip: content-box;
  border-color: transparent;
  outline: 2px solid var(--color-brass-deep);
}

.previewed {
  outline: 1.5px solid var(--color-ink-faint);
}
</style>
