<template>
  <div
    v-if="model && period"
    ref="card"
    class="card-shell p-0 outline-none md:p-6"
    :class="`${interval}-profit-calendar`"
    tabindex="-1"
  >
    <alert-message v-if="error" variant="warning" class="m-3.5 md:mx-0 md:mt-0">
      <div ref="notice" class="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span>Could not refresh the {{ interval }} history. Showing data as of {{ asOf }}.</span>
        <app-button size="sm" @click="emit('retry')">
          {{ refreshing ? 'Retrying…' : 'Try again' }}
        </app-button>
      </div>
    </alert-message>
    <div class="calendar-body hidden md:flex">
      <div class="calendar-main">
        <div class="calendar-head">
          <h2 class="calendar-heading">{{ heading }}</h2>
          <span class="calendar-span">{{ model.span }}</span>
        </div>
        <component
          :is="GRIDS[interval]"
          :model="model"
          :years="years"
          :selected="period.key"
          :previewed="previewKey"
          @select="select"
          @preview="previewKey = $event"
        />
        <daily-profit-legend :missing="hasMissingPeriod(years)" :steps="model.unit.steps">
          <div v-if="notes.length" class="year-notes mr-0.5 ml-auto grid gap-y-0.75 text-right">
            <p v-for="note in notes" :key="note" class="m-0">{{ note }}</p>
          </div>
        </daily-profit-legend>
      </div>
      <div class="calendar-side">
        <period-profit-panel
          class="calendar-day"
          :period="preview ?? period"
          :name="model.unit.name"
          :previous="movePeriod(model, period.key, -1)"
          :next="movePeriod(model, period.key, 1)"
          @select="select"
        />
        <period-profit-figures class="calendar-period" :model="model" @select="select" />
      </div>
    </div>
    <period-profit-compact class="md:hidden" :model="model" :years="years" :heading="heading" />
    <p class="sr-only" role="status">{{ announcement }}</p>
  </div>
  <alert-message v-else-if="model === null" variant="info" role="none">
    {{ notEnough(interval) }}
  </alert-message>
  <div
    v-else
    class="card-shell p-0 md:p-6"
    :class="`${interval}-profit-calendar`"
    aria-hidden="true"
  >
    <div class="calendar-body hidden md:flex">
      <div class="calendar-main skeleton min-h-75"></div>
      <div class="calendar-side">
        <div class="calendar-day skeleton h-22 @min-[800px]:h-27.5"></div>
        <div class="calendar-period">
          <div class="skeleton h-32 @min-[945px]:@max-[1057px]:h-16 @min-[1057px]:h-46.5"></div>
        </div>
      </div>
    </div>
    <div class="skeleton h-101 md:hidden"></div>
  </div>
</template>

<script lang="ts" setup>
import { computed, ref, toRef, watch } from 'vue'
import { usePeriodSelection } from '../../composables/use-period-selection'
import {
  notEnough,
  PERIOD_INTERVALS,
  type PeriodInterval,
} from '../../composables/use-summary-interval'
import { movePeriod, type PeriodProfit } from '../../services/period-profit'
import { hasMissingPeriod, periodYears, yearNotes } from '../../services/period-profit-years'
import { formatFullDate } from '../../utils/iso-dates'
import AlertMessage from '../shared/alert-message.vue'
import AppButton from '../shared/app-button.vue'
import DailyProfitLegend from './daily-profit-legend.vue'
import MonthlyProfitGrid from './monthly-profit-grid.vue'
import PeriodProfitCompact from './period-profit-compact.vue'
import PeriodProfitFigures from './period-profit-figures.vue'
import PeriodProfitPanel from './period-profit-panel.vue'
import WeeklyProfitGrid from './weekly-profit-grid.vue'
import YearlyProfitGrid from './yearly-profit-grid.vue'

const props = defineProps<{
  interval: PeriodInterval
  model: PeriodProfit | null | undefined
  error: Error | null
  refreshing: boolean
}>()

const emit = defineEmits<{ retry: [] }>()

const GRIDS = { weekly: WeeklyProfitGrid, monthly: MonthlyProfitGrid, yearly: YearlyProfitGrid }

const { period, preview, previewKey, announcement, select } = usePeriodSelection(
  toRef(() => props.model)
)

const card = ref<HTMLElement | null>(null)
const notice = ref<HTMLElement | null>(null)

const heading = computed(() => `${PERIOD_INTERVALS[props.interval].label} profit`)

const years = computed(() => (props.model ? periodYears(props.model) : []))

const notes = computed(() => yearNotes(years.value))

const asOf = computed(() =>
  props.model ? formatFullDate(props.model.periods[props.model.periods.length - 1].row.date) : ''
)

watch(
  () => props.error,
  error => {
    if (!error && notice.value?.contains(document.activeElement)) card.value?.focus()
  }
)
</script>

<style scoped>
.calendar-body {
  flex-wrap: wrap;
  gap: 28px 44px;
  container: calendar / inline-size;
}

.calendar-main {
  display: flex;
  flex: 1 1 100%;
  flex-direction: column;
  min-width: 0;
}

.calendar-side {
  display: flex;
  flex: 1 1 100%;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.calendar-period {
  padding-top: 14px;
  border-top: 1px solid var(--color-hairline);
}

.calendar-head {
  display: flex;
  align-items: center;
  column-gap: 16px;
  padding-bottom: 1.25rem;
}

.calendar-heading {
  margin: 0;
  font-size: 1.125rem;
}

.calendar-span {
  font-size: var(--text-base);
  font-weight: 500;
  white-space: nowrap;
}

@container (min-width: 800px) and (max-width: 944.98px) {
  .calendar-side {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 412px;
    gap: 0 44px;
    padding-top: 20px;
    border-top: 1px solid var(--color-hairline);
  }

  .calendar-period {
    align-self: start;
    padding-top: 0;
    border-top: 0;
  }
}

@container (min-width: 945px) {
  .calendar-main {
    flex: 1 1 0;
  }
}

@container (min-width: 945px) and (max-width: 1056.98px) {
  .calendar-side {
    display: contents;
  }

  .calendar-day {
    flex: 0 0 300px;
  }

  .calendar-period {
    flex: 1 1 100%;
  }
}

@container (min-width: 1057px) {
  .calendar-side {
    flex: 0 0 412px;
  }

  .calendar-period {
    margin-top: auto;
  }
}
</style>
