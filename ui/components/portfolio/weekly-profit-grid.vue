<template>
  <div
    ref="grid"
    class="weekly-grid"
    role="application"
    aria-label="Weekly profit map"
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
      <span
        v-for="(weeks, month) in tiles[row]"
        :key="month"
        class="month-weeks"
        :style="tileOf(row, month, weeks.length)"
      >
        <template v-for="(week, position) in weeks" :key="position">
          <span
            v-if="week?.kind === 'observed'"
            class="week-cell selectable"
            :class="[
              STEP_CLASSES[week.step],
              {
                selected: week.key === selected,
                previewed: week.key === previewed && week.key !== selected,
              },
            ]"
            :style="{ gridRow: position + 1 }"
            role="img"
            :aria-label="week.name"
            :title="week.name"
            v-bind="currentOf(week.key)"
            @click="onClick(week.key)"
            @pointerenter="onEnter(week.key, $event)"
          />
          <span
            v-else-if="week"
            class="border border-dashed border-ink-faint"
            :style="{ gridRow: position + 1 }"
            role="img"
            :aria-label="week.name"
            :title="week.name"
          />
        </template>
      </span>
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
import { computed } from 'vue'
import { usePeriodGrid } from '../../composables/use-period-selection'
import { STEP_CLASSES } from '../../services/daily-profit-calendar'
import { percentClass, type PeriodProfit } from '../../services/period-profit'
import type { PeriodYear } from '../../services/period-profit-years'
import { weeksByMonth } from '../../services/weekly-profit'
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

const tiles = computed(() => props.years.map(weeksByMonth))

const tileOf = (row: number, month: number, weeks: number) => ({
  gridRow: row + FIRST_YEAR_ROW,
  gridColumn: month + FIRST_MONTH_COLUMN,
  gridTemplateRows: `repeat(${weeks}, minmax(0, 1fr))`,
})
</script>

<style scoped src="./period-grid.css"></style>

<style scoped>
.weekly-grid {
  display: grid;
  grid-template-columns: auto repeat(12, minmax(0, 1fr)) auto;
  grid-template-rows: auto;
  grid-auto-rows: 46px;
  gap: 8px;
  margin-inline: 2px;
  border-radius: var(--radius-control);
  outline: none;
  font-size: var(--text-label);
  font-variant-numeric: tabular-nums;
  line-height: 1;
}

.weekly-grid:focus-visible {
  outline: 2px solid var(--color-brass);
  outline-offset: 4px;
}

.month-weeks {
  display: grid;
  gap: 1px;
  justify-self: center;
  width: min(100%, 36px);
}

.month-weeks > :first-child {
  border-top-left-radius: var(--radius-container);
  border-top-right-radius: var(--radius-container);
}

.month-weeks > :last-child {
  border-bottom-right-radius: var(--radius-container);
  border-bottom-left-radius: var(--radius-container);
}

.selected {
  position: relative;
  outline: 2px solid var(--color-brass-deep);
}

.previewed {
  position: relative;
  outline: 1.5px solid var(--color-ink-faint);
}
</style>
