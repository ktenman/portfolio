<template>
  <div
    ref="root"
    class="chart-container absolute inset-0"
    :class="{ 'touch-pan-y touch-pinch-zoom select-none [-webkit-touch-callout:none]': selectable }"
    :style="{ cursor }"
    data-testid="summary-chart"
    v-if="chartData"
  >
    <chart-earned-marks v-if="marks && frame" :frame="frame" v-bind="marks" />
    <canvas ref="canvas" class="relative"></canvas>
    <chart-period-layer
      v-if="selectable && frame"
      v-model:period="period"
      :frame="frame"
      :drag="drag"
      :ring="ring"
      :today="today ?? frameBounds(frame).to"
      :back-to="backLabel ?? null"
      :compact="isCompact"
      @zoom="emit('zoom')"
      @back="emit('back')"
      @legend="legendHidden = $event"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { Chart, type ChartOptions, type LegendItem } from 'chart.js'
import {
  formatCurrencyWithSymbol,
  formatDate,
  formatDateTime,
  formatSignedCurrency,
} from '../../utils/formatters'
import { CHART_COLORS, schemeColor, withAlpha } from '../../constants/chart-colors'
import { useTheme } from '../../composables/use-theme'
import {
  CHART_LINES,
  useChartLines,
  type ChartDataPoint,
  type PerformanceChartData,
} from '../../composables/use-portfolio-chart'
import { usePeriodGesture } from '../../composables/use-period-gesture'
import { MARKS_WIDTH, frameBounds, type ChartFrame } from '../../services/chart-frame'
import { MIN_PERIOD_DAYS, type ChartPeriod } from '../../services/chart-period'
import { daysBetween } from '../../utils/iso-dates'
import { createPeriodVeil } from '../../plugins/period-veil'
import ChartEarnedMarks from './chart-earned-marks.vue'
import ChartPeriodLayer from './chart-period-layer.vue'
import {
  chartTheme,
  crosshair,
  rangeExtremes,
  compactAmount,
  percentAmount,
} from '../../plugins/chart'
import { edgeDates, innerScale, roomForLabels } from '../../plugins/inner-scale'

interface Props {
  data: ChartDataPoint | PerformanceChartData | null
  added?: number
  today?: string
  backLabel?: string | null
}

const props = defineProps<Props>()
const period = defineModel<ChartPeriod | null>('period', { default: null })
const emit = defineEmits<{
  zoom: []
  back: []
}>()

const isPerformance = computed(() => props.data !== null && 'benchmarks' in props.data)

const summary = computed(() => (props.data && !('benchmarks' in props.data) ? props.data : null))

const { isCompact, isShown, toggle } = useChartLines()

const lineDataset = (seriesId: string, label: string, color: string, data: (number | null)[]) => ({
  seriesId,
  label,
  hidden: !isShown(seriesId),
  borderColor: color,
  backgroundColor: color,
  pointHoverBackgroundColor: color,
  data,
  yAxisID: 'y',
})

const canvas = ref<HTMLCanvasElement | null>(null)
const root = ref<HTMLElement | null>(null)

let chart: Chart<'line'> | null = null

const dates = computed(() => props.data?.labels ?? [])

const isIntraday = computed(() => dates.value.some(label => label.includes('T')))

const selectable = computed(() => {
  const labels = dates.value
  if (labels.length < 2 || isIntraday.value) return false
  return daysBetween(labels[0], labels[labels.length - 1]) >= MIN_PERIOD_DAYS
})

const shownPeriod = computed(() => (selectable.value ? period.value : null))
const hasPeriod = computed(() => shownPeriod.value !== null)
const frame = ref<ChartFrame | null>(null)
const legendHidden = ref(false)
const legendVeiled = computed(() => selectable.value && legendHidden.value)

const hasPercent = computed(() => !isPerformance.value && isShown('xirrAnnualReturn'))
const hasMarks = computed(() => !isCompact.value && !isPerformance.value && isShown('earned'))

const marks = computed(() => {
  if (!summary.value || !hasMarks.value || hasPeriod.value || props.added === undefined) return null
  const { totalValues, withoutEarnings } = summary.value
  const last = totalValues.length - 1
  return { value: totalValues[last], without: withoutEarnings[last], added: props.added }
})

const { drag, ring, inside, cursor } = usePeriodGesture({
  root,
  frame,
  period,
  enabled: selectable,
  zoom: () => emit('zoom'),
})

const periodVeil = createPeriodVeil({
  drawing: () => ({
    period: shownPeriod.value,
    dragging: drag.value !== null,
    inside: inside.value,
  }),
  dates: () => dates.value,
  onFrame: next => {
    frame.value = next
  },
})

const veiledLabels = (target: Chart): LegendItem[] =>
  Chart.defaults.plugins.legend.labels.generateLabels(target).map(item => ({
    ...item,
    fontColor: 'transparent',
    fillStyle: 'transparent',
    strokeStyle: 'transparent',
  }))

const { dark } = useTheme()

const paint = (color: string) => schemeColor(color, dark.value)

const chartData = computed(() => {
  if (!props.data) return null

  const labels = props.data.labels.map(label =>
    label.includes('T') ? formatDateTime(label) : formatDate(label)
  )

  if ('benchmarks' in props.data) {
    return {
      labels,
      datasets: [
        lineDataset('portfolio', 'Portfolio', paint(CHART_COLORS[0]), props.data.portfolioValues),
        ...props.data.benchmarks.map(({ key, label, color, values }) =>
          lineDataset(key, label, paint(color), values)
        ),
      ],
    }
  }

  const { gainArea, gainEdge, gainFill, label: dash, lossArea } = chartTheme.value
  const details = {
    totalValue: {
      data: props.data.totalValues,
      backgroundColor: withAlpha(paint(CHART_COLORS[0]), 0.08),
      fill: !isShown('earned'),
      rangeExtremes: hasPeriod.value ? null : props.data.extremes,
    },
    earned: {
      data: props.data.withoutEarnings,
      borderDash: [5, 4],
      borderWidth: 1.5,
      fill: { target: 0, above: lossArea, below: gainArea },
      pointStyle: 'rect' as const,
      pointBackgroundColor: gainFill,
      pointBorderColor: gainEdge,
      pointBorderWidth: 1,
      pointHoverRadius: 0,
    },
    totalProfit: {
      data: props.data.profitValues,
      rangeExtremes: hasPeriod.value ? null : props.data.profitExtremes,
    },
    xirrAnnualReturn: { data: props.data.xirrValues, yAxisID: 'y1' },
    earningsPerMonth: { data: props.data.earningsValues },
  }

  return {
    labels,
    datasets: CHART_LINES.map(({ key, title, label, color }) => ({
      ...lineDataset(key, isCompact.value ? label : title, color ? paint(color) : dash, []),
      ...details[key],
    })),
  }
})

const tickFont = { size: 11 }

const DOT_ROOM = 6

const percentTick = (value: number | string) => `${percentAmount.format(Number(value))}%`

const dateGap = computed(() => (isPerformance.value ? 8 : 25))
const dateAlign = computed(() => (dates.value.length > 1 ? 'inner' : 'start'))

const chartOptions = computed<ChartOptions<'line'>>(() => ({
  responsive: true,
  maintainAspectRatio: false,
  animation: false,
  clip: DOT_ROOM,
  interaction: {
    mode: 'index',
    intersect: false,
  },
  layout: {
    padding: isCompact.value
      ? { top: props.backLabel ? 70 : 38, left: 14, right: hasPercent.value ? 0 : 14 }
      : { top: 28, right: hasMarks.value ? MARKS_WIDTH : DOT_ROOM },
  },
  elements: {
    point: {
      radius: 0,
      hoverRadius: 5,
      hoverBorderWidth: 2,
      hoverBorderColor: chartTheme.value.surface,
    },
    line: {
      cubicInterpolationMode: 'monotone',
      borderWidth: 2,
    },
  },
  plugins: {
    filler: { drawTime: 'beforeDatasetsDraw' },
    tooltip: {
      ...chartTheme.value.tooltip,
      callbacks: {
        label: context => {
          const { label, yAxisID } = context.dataset
          const value = context.parsed.y
          if (value === null) return ` ${label}`
          if (label === 'Earned') {
            const total = Number(chartData.value?.datasets[0].data[context.dataIndex])
            return ` ${label}  ${formatSignedCurrency(Number((total - value).toFixed(2)), 'EUR')}`
          }
          const formatted =
            isPerformance.value || yAxisID === 'y1'
              ? `${value.toFixed(2)}%`
              : formatCurrencyWithSymbol(value)
          return ` ${label}  ${formatted}`
        },
      },
    },
    legend: {
      display: !isCompact.value || isPerformance.value,
      position: 'bottom' as const,
      align: 'start' as const,
      onClick: (_event, item) => {
        const line = chartData.value?.datasets[item.datasetIndex ?? -1]
        if (line && !legendVeiled.value) toggle(line.seriesId)
      },
      labels: {
        usePointStyle: true,
        boxWidth: 6,
        boxHeight: 6,
        padding: 16,
        color: chartTheme.value.label,
        font: tickFont,
        ...(legendVeiled.value && { generateLabels: veiledLabels }),
      },
    },
  },
  scales: {
    x: {
      border: { display: false },
      grid: { display: false, tickLength: isCompact.value ? 4 : dateGap.value },
      ...(isCompact.value && { afterBuildTicks: edgeDates(isIntraday.value ? 3 : 4) }),
      ticks: {
        ...(isCompact.value && { align: dateAlign.value, autoSkip: false, maxRotation: 0 }),
        maxTicksLimit: 5,
        color: hasPeriod.value ? 'transparent' : chartTheme.value.label,
        font: tickFont,
      },
    },
    y: {
      type: 'linear' as const,
      display: !isCompact.value,
      position: 'left' as const,
      ...(isCompact.value
        ? { afterBuildTicks: roomForLabels }
        : { grace: summary.value?.extremes ? '10%' : 0 }),
      border: { display: false },
      grid: { color: chartTheme.value.grid },
      ticks: {
        maxTicksLimit: 8,
        color: chartTheme.value.label,
        font: tickFont,
        callback: value =>
          isPerformance.value ? percentTick(value) : `€${compactAmount.format(Number(value))}`,
      },
    },
    y1: {
      display: hasPercent.value,
      type: 'linear' as const,
      position: 'right' as const,
      border: { display: false },
      grid: {
        drawOnChartArea: false,
      },
      ticks: {
        maxTicksLimit: 8,
        color: chartTheme.value.label,
        font: tickFont,
        callback: percentTick,
      },
    },
  },
}))

watch(
  [chartData, chartOptions, canvas],
  ([data, options, element]) => {
    if (!element || !data) {
      chart?.destroy()
      chart = null
      return
    }
    if (chart) {
      chart.data = data
      chart.options = options
      chart.update('none')
      return
    }
    chart = new Chart(element, {
      type: 'line',
      data,
      options,
      plugins: [crosshair, innerScale, rangeExtremes, periodVeil],
    })
  },
  { flush: 'post' }
)

watch([shownPeriod, drag, inside], () => chart?.draw())

onBeforeUnmount(() => chart?.destroy())
</script>
