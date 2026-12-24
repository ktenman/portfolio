<template>
  <div>
    <div class="compact-head">
      <div class="compact-title">
        <h2 class="compact-heading">{{ heading }}</h2>
        <span class="compact-counts">{{ model.up }} up · {{ model.down }} down</span>
      </div>
      <p class="compact-span">{{ model.span }}</p>
      <yearly-profit-grid
        v-if="model.unit.name === 'year'"
        compact
        class="mt-3"
        :model="model"
        :years="years"
        selected=""
        :previewed="null"
      />
      <div v-else class="dot-grid" aria-hidden="true">
        <span />
        <span v-for="(letter, index) in LETTERS" :key="index" class="dot-letter">{{ letter }}</span>
        <span />
        <template v-for="(year, row) in years" :key="year.year">
          <span class="dot-year">{{ year.year }}</span>
          <template v-if="bands">
            <template v-for="(weeks, index) in bands[row]" :key="index">
              <span v-if="hasWeeks(weeks)" class="week-bands">
                <span
                  v-for="(week, position) in weeks"
                  :key="position"
                  class="week-band"
                  :class="bandClass(week)"
                />
              </span>
              <span v-else />
            </template>
          </template>
          <template v-else>
            <template v-for="(slot, index) in year.slots" :key="index">
              <daily-profit-cell
                v-if="slot"
                :variant="slot.kind === 'observed' ? slot.step : 'missing'"
              />
              <span v-else />
            </template>
          </template>
          <span class="dot-total" :class="percentClass(year.percent)">{{ year.text }}</span>
        </template>
      </div>
      <div
        v-if="notes.length"
        class="year-notes mt-2.5 text-center text-balance text-label leading-[1.4] text-ink-soft"
        aria-hidden="true"
      >
        <p v-for="note in notes" :key="note" class="m-0">{{ note }}</p>
      </div>
      <span v-for="year in years" :key="year.year" class="sr-only">{{ year.name }}</span>
    </div>
    <div class="compact-row">
      <div class="compact-flat">
        <p class="compact-label">Flat {{ model.unit.name }}s</p>
        <p class="compact-sub">{{ flatHint(model.unit) }}</p>
      </div>
      <span class="compact-value">{{ model.flat }}</span>
    </div>
    <div class="compact-row">
      <p class="compact-label">Average {{ model.unit.name }}</p>
      <span class="compact-value" :class="getGainLossClass(model.average)">
        <template v-if="average">
          <span>{{ average[0] }}</span>
          <span class="compact-cents">{{ average[1] }}</span>
        </template>
        <template v-else>—</template>
      </span>
    </div>
    <div v-if="model.excluded" class="compact-row">
      <p class="compact-sub">{{ model.excluded }}</p>
    </div>
    <div v-for="extreme in extremes" :key="extreme.label" class="compact-row compact-extreme">
      <div>
        <p class="compact-label">
          {{ extreme.label }}
          <span class="sr-only">by euro profit</span>
          ·
          {{ extreme.period.label }}
        </p>
        <p class="compact-sub">{{ extreme.period.closing }}</p>
      </div>
      <div class="compact-change">
        <span class="compact-amount" :class="getGainLossClass(extreme.period.change)">
          <span>{{ extreme.amount[0] }}</span>
          <span class="compact-cents">{{ extreme.amount[1] }}</span>
        </span>
        <span class="compact-percent" :class="percentClass(extreme.period.percent)">
          {{ formatPeriodChange(extreme.period.percent) }}
        </span>
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed } from 'vue'
import { STEP_CLASSES } from '../../services/change-steps'
import {
  extremePeriods,
  flatHint,
  formatPeriodChange,
  percentClass,
  type PeriodProfit,
} from '../../services/period-profit'
import { yearNotes, type PeriodSlot, type PeriodYear } from '../../services/period-profit-years'
import { weeksByMonth } from '../../services/weekly-profit'
import { formatCurrencyChange, getGainLossClass, splitCents } from '../../utils/formatters'
import { MONTHS } from '../../utils/iso-dates'
import DailyProfitCell from './daily-profit-cell.vue'
import YearlyProfitGrid from './yearly-profit-grid.vue'

const props = defineProps<{
  model: PeriodProfit
  years: PeriodYear[]
  heading: string
}>()

const LETTERS = MONTHS.map(month => month[0])

const hasWeeks = (weeks: PeriodSlot[]) => weeks.some(week => week !== null)

const bandClass = (week: PeriodSlot) => {
  if (!week) return ''
  return week.kind === 'missing' ? 'missing' : STEP_CLASSES[week.step]
}

const bands = computed(() =>
  props.model.unit.name === 'week' ? props.years.map(weeksByMonth) : null
)

const notes = computed(() => yearNotes(props.years))

const average = computed(() =>
  props.model.average === null ? null : splitCents(formatCurrencyChange(props.model.average))
)

const extremes = computed(() =>
  extremePeriods(props.model).map(extreme => ({
    ...extreme,
    amount: splitCents(formatCurrencyChange(extreme.period.change)),
  }))
)
</script>

<style scoped src="./profit-compact.css"></style>

<style scoped>
.compact-head {
  padding: 14px 14px 12px;
}

.compact-span {
  margin: 8px 0 0;
  font-weight: 500;
  text-align: center;
}

.dot-grid {
  display: grid;
  grid-template-columns: auto repeat(12, minmax(0, 18px)) auto;
  gap: 4px;
  align-items: center;
  justify-content: center;
  margin-top: 12px;
  font-size: var(--text-label);
  font-variant-numeric: tabular-nums;
  line-height: 1;
}

.dot-letter {
  justify-self: center;
  color: var(--color-ink-soft);
}

.dot-year {
  padding-right: 4px;
  color: var(--color-ink-soft);
}

.dot-total {
  justify-self: end;
  padding-left: 8px;
  white-space: nowrap;
}

.week-bands {
  display: grid;
  grid-auto-rows: minmax(0, 1fr);
  gap: 1px;
  height: 26px;
  border-radius: 4px;
  overflow: hidden;
}

.week-band.missing {
  border: 1px dashed var(--color-ink-faint);
}
</style>
