<template>
  <div
    v-for="group in groups"
    :key="group.label"
    class="flex items-center gap-1.5"
    :class="group.class"
    role="group"
    :aria-label="group.label"
    @pointerenter="group.near"
    @focusin="group.near"
  >
    <span class="me-1 shrink-0 text-label font-medium text-ink md-down:me-0 md-down:min-w-13.5">
      {{ group.label }}
    </span>
    <div class="flex flex-wrap gap-1.5 md-down:gap-1">
      <button
        v-for="{ key, label, color, pressed, select } in group.chips"
        :key="key"
        class="platform-btn disabled:pointer-events-none disabled:opacity-50 md-down:px-[clamp(6px,(100vw-360px)/8+6px,11px)]"
        :class="{ active: pressed }"
        :aria-pressed="pressed"
        :disabled="group.disabled"
        type="button"
        @click="select"
      >
        <span
          class="h-2 shrink-0"
          :class="color ? 'w-2 rounded-full' : EARNED_SWATCH"
          :style="color && { backgroundColor: schemeColor(color, dark) }"
          aria-hidden="true"
        ></span>
        {{ label }}
      </button>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { computed } from 'vue'
import {
  BENCHMARKS,
  CHART_LINES,
  useBenchmarkSelection,
  useChartLines,
} from '../../composables/use-portfolio-chart'
import { useTheme } from '../../composables/use-theme'
import { schemeColor } from '../../constants/chart-colors'

const props = defineProps<{ comparing: boolean }>()

const emit = defineEmits<{ near: [] }>()

const EARNED_SWATCH = 'w-2.5 rounded-[1px] border border-gain-step-3 bg-gain-step-2'

const { dark } = useTheme()
const { isShown, toggle } = useChartLines()
const benchmarks = useBenchmarkSelection()

const groups = computed(() => [
  {
    label: 'Show',
    class: 'not-md-down:hidden',
    disabled: props.comparing,
    chips: CHART_LINES.filter(({ key }) => key !== 'totalValue').map(line => ({
      ...line,
      pressed: !props.comparing && isShown(line.key),
      select: () => toggle(line.key),
    })),
  },
  {
    label: 'Compare',
    near: () => emit('near'),
    chips: BENCHMARKS.map(benchmark => {
      const others = benchmarks.value.filter(key => key !== benchmark.key)
      const pressed = benchmarks.value.includes(benchmark.key)
      const select = () => {
        benchmarks.value = pressed ? others : [...others, benchmark.key]
      }
      return { ...benchmark, pressed, select }
    }),
  },
])
</script>
