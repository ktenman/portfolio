<template>
  <div class="period-panel">
    <p class="period-label">{{ label }}</p>
    <p class="period-change">
      <span class="period-amount" :class="getGainLossClass(period.change)">
        <span>{{ amount[0] }}</span>
        <span class="period-cents">{{ amount[1] }}</span>
      </span>
      <span class="period-percent" :class="percentClass(period.percent)">
        {{ formatPeriodChange(period.percent) }}
      </span>
    </p>
    <div class="period-texts">
      <p class="period-detail">{{ period.detail }}</p>
      <p v-if="period.note" class="period-note">{{ period.note }}</p>
    </div>
    <div class="period-buttons">
      <daily-profit-arrow
        v-for="button in buttons"
        :key="button.label"
        :label="button.label"
        :direction="button.direction"
        :disabled="!button.target"
        @press="go(button.target)"
      />
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed } from 'vue'
import { SEPARATOR } from '../../services/daily-profit-calendar'
import {
  formatPeriodChange,
  percentClass,
  type ObservedPeriod,
  type PeriodUnit,
} from '../../services/period-profit'
import { formatCurrencyChange, getGainLossClass, splitCents } from '../../utils/formatters'
import DailyProfitArrow from './daily-profit-arrow.vue'

const props = defineProps<{
  period: ObservedPeriod
  name: PeriodUnit['name']
  previous: string | null
  next: string | null
}>()

const emit = defineEmits<{ select: [key: string] }>()

const label = computed(() =>
  props.period.coverage
    ? `${props.period.title}${SEPARATOR}${props.period.coverage}`
    : props.period.title
)

const amount = computed(() => splitCents(formatCurrencyChange(props.period.change)))

const buttons = computed(() => [
  { label: `Previous ${props.name}`, target: props.previous, direction: 'back' as const },
  { label: `Next ${props.name}`, target: props.next, direction: 'forward' as const },
])

const go = (target: string | null) => {
  if (target) emit('select', target)
}
</script>

<style scoped>
.period-panel {
  position: relative;
  container-type: inline-size;
}

.period-label {
  margin: 0;
  padding-right: calc(4rem - 8px);
  font-size: var(--text-label);
  font-weight: 500;
  line-height: 1.35rem;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--color-ink-soft);
}

.period-change {
  display: flex;
  align-items: baseline;
  gap: 12px;
  min-height: 1lh;
  margin: 6px 0 0;
  font-size: var(--text-title);
  font-weight: 550;
  line-height: 1.2;
}

.period-cents {
  font-size: 0.5em;
  font-weight: 500;
}

.period-percent {
  font-size: var(--text-control);
}

.period-texts {
  min-height: calc(2lh + 2px);
  margin-top: 6px;
  font-size: var(--text-2xs);
  color: var(--color-ink-soft);
}

.period-detail,
.period-note {
  margin: 0;
}

.period-note {
  margin-top: 2px;
  color: var(--color-notice);
}

.period-buttons {
  position: absolute;
  top: calc((1.35rem - 2rem) / 2);
  right: -8px;
  display: flex;
}

@media (max-width: 768px) {
  .period-label {
    padding-right: calc(5.5rem - 14px);
  }

  .period-buttons {
    top: calc((1.35rem - 2.75rem) / 2);
    right: -14px;
  }
}

@container (min-width: 580px) {
  .period-texts {
    display: flex;
    gap: 12px;
    min-height: 1lh;
  }

  .period-note {
    margin-top: 0;
  }
}
</style>
