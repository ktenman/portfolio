<template>
  <div class="period" role="group" aria-label="Period">
    <daily-profit-arrow
      label="Earlier period"
      direction="back"
      :disabled="earlierDisabled"
      :aria-busy="busy || undefined"
      @press="emit('earlier')"
    />
    <span class="period-dates">{{ dates }}</span>
    <daily-profit-arrow
      label="Later period"
      direction="forward"
      :disabled="laterDisabled"
      @press="emit('later')"
    />
  </div>
</template>

<script lang="ts" setup>
import DailyProfitArrow from './daily-profit-arrow.vue'

defineProps<{
  dates: string
  earlierDisabled: boolean
  laterDisabled: boolean
  busy: boolean
}>()

const emit = defineEmits<{ earlier: []; later: [] }>()
</script>

<style scoped>
.period {
  display: flex;
  align-items: center;
  margin-block: -1rem;
}

.period-dates {
  order: 1;
  margin-left: 8px;
  font-size: var(--text-base);
  font-weight: 500;
  text-align: center;
  white-space: nowrap;
}

@media (max-width: 767.98px) {
  .period {
    justify-content: space-between;
    margin-block: 0;
  }

  .period-dates {
    order: 0;
    margin-left: 0;
    white-space: normal;
    text-wrap: balance;
  }

  .period button:focus-visible {
    outline-offset: -2px;
  }
}
</style>
