<template>
  <div class="profit-figures">
    <div class="figures-body">
      <div>
        <dl class="figure-row">
          <div class="figure">
            <dt class="figure-label">Up {{ model.unit.name }}s</dt>
            <dd class="figure-value">{{ model.up }}</dd>
          </div>
          <div class="figure">
            <dt class="figure-label">Down {{ model.unit.name }}s</dt>
            <dd class="figure-value">{{ model.down }}</dd>
          </div>
          <div class="figure">
            <dt class="figure-label">Flat {{ model.unit.name }}s</dt>
            <dd class="figure-value">
              {{ model.flat }}
              <span class="figure-hint">{{ flatHint(model.unit) }}</span>
            </dd>
          </div>
          <div class="figure">
            <dt class="figure-label">Average {{ model.unit.name }}</dt>
            <dd class="figure-value" :class="getGainLossClass(model.average)">
              <span v-if="average">
                <span>{{ average[0] }}</span>
                <span class="figure-cents">{{ average[1] }}</span>
              </span>
              <span v-else>—</span>
            </dd>
          </div>
        </dl>
        <p v-if="model.excluded" class="figures-excluded figure-hint mt-2.5 mb-0">
          {{ model.excluded }}
        </p>
      </div>
      <div v-if="extremes.length" class="extreme-buttons">
        <button
          v-for="extreme in extremes"
          :key="extreme.label"
          type="button"
          class="extreme-btn platform-btn md-down:min-h-11"
          @click="emit('select', extreme.period.key)"
        >
          <span class="extreme-content">
            <span class="extreme-label">
              {{ extreme.label }}
              <span class="sr-only">by euro profit</span>
            </span>
            <span class="extreme-value">
              <span class="extreme-amount" :class="getGainLossClass(extreme.period.change)">
                {{ formatCurrencyChange(extreme.period.change) }}
              </span>
              <span>{{ extreme.period.label }}</span>
            </span>
          </span>
        </button>
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed } from 'vue'
import { extremePeriods, flatHint, type PeriodProfit } from '../../services/period-profit'
import { formatCurrencyChange, getGainLossClass, splitCents } from '../../utils/formatters'

const props = defineProps<{ model: PeriodProfit }>()

const emit = defineEmits<{ select: [key: string] }>()

const average = computed(() =>
  props.model.average === null ? null : splitCents(formatCurrencyChange(props.model.average))
)

const extremes = computed(() => extremePeriods(props.model))
</script>

<style scoped src="./profit-figures.css"></style>
