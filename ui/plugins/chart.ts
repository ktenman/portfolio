import {
  Chart,
  type Plugin,
  LineController,
  LineElement,
  PointElement,
  LinearScale,
  CategoryScale,
  Title,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js'
import { computed } from 'vue'
import type { RangeExtremes } from '../composables/use-portfolio-chart'
import { useTheme } from '../composables/use-theme'
import { formatCurrencyWithSymbol } from '../utils/formatters'

Chart.register(
  LineController,
  LineElement,
  PointElement,
  LinearScale,
  CategoryScale,
  Title,
  Tooltip,
  Legend,
  Filler
)

Chart.defaults.font.family =
  getComputedStyle(document.body).fontFamily || Chart.defaults.font.family

const PROBE_ID = 'chart-colour-probe'

const probe = (): HTMLElement => {
  const existing = document.getElementById(PROBE_ID)
  if (existing) return existing
  const created = document.createElement('span')
  created.id = PROBE_ID
  created.hidden = true
  document.body.append(created)
  return created
}

export const compactAmount = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumFractionDigits: 1,
})

export const percentAmount = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 2,
})

const TOOLTIP_LAYOUT = {
  titleFont: { size: 11, weight: 500 },
  titleMarginBottom: 8,
  bodyFont: { size: 12 },
  bodySpacing: 6,
  padding: 12,
  cornerRadius: 8,
  caretSize: 5,
  boxPadding: 6,
  usePointStyle: true,
} as const

const { dark } = useTheme()

export const chartTheme = computed(() => {
  const element = probe()
  element.style.colorScheme = dark.value ? 'dark' : 'light'
  const resolve = (token: string): string => {
    element.style.color = `var(--color-${token})`
    return getComputedStyle(element).color
  }
  const [fill, text, rule] = dark.value
    ? ['surface-hover', 'ink', 'hairline-strong']
    : ['gray-700', 'paper', 'gray-700']
  return {
    grid: resolve('hairline'),
    label: resolve('ink-soft'),
    surface: resolve('surface'),
    brass: resolve('brass'),
    crosshair: resolve('ink-faint'),
    ink: resolve('ink'),
    gainArea: resolve('gain-step-1'),
    lossArea: resolve('loss-step-1'),
    gainFill: resolve('gain-step-2'),
    gainEdge: resolve('gain-step-3'),
    tooltip: {
      ...TOOLTIP_LAYOUT,
      backgroundColor: resolve(fill),
      titleColor: resolve(text),
      bodyColor: resolve(text),
      borderColor: resolve(rule),
      borderWidth: dark.value ? 1 : 0,
    },
  }
})

const strokeVerticalLine = (
  ctx: CanvasRenderingContext2D,
  x: number,
  from: number,
  to: number,
  dash: number[] = []
) => {
  ctx.lineWidth = 1
  ctx.strokeStyle = chartTheme.value.crosshair
  ctx.setLineDash(dash)
  ctx.beginPath()
  ctx.moveTo(x, from)
  ctx.lineTo(x, to)
  ctx.stroke()
}

export const crosshair: Plugin = {
  id: 'crosshair',
  afterDatasetsDraw(chart) {
    const active = chart.tooltip?.getActiveElements() ?? []
    if (!active.length) return
    const { x } = active[0].element
    const { top, bottom } = chart.chartArea
    const { ctx } = chart
    ctx.save()
    strokeVerticalLine(ctx, x, top, bottom, [2, 4])
    ctx.restore()
  },
}

const ABOVE = -1
const BELOW = 1
type Direction = typeof ABOVE | typeof BELOW

const MARKER_RADIUS = 3.5
const TICK_START = 7
const TICK_END = 14
const LABEL_OFFSET = 17
const LABEL_HEIGHT = 11

interface ExtremesDataset {
  rangeExtremes?: RangeExtremes | null
}

interface HaloText {
  text: string
  x: number
  y: number
  color: string
}

const extremesOf = (dataset: unknown) => (dataset as ExtremesDataset | undefined)?.rangeExtremes

export const markersOf = (chart: Chart) => {
  const { ctx, chartArea, data } = chart
  const shown = data.datasets.findIndex(
    (dataset, index) => extremesOf(dataset) && chart.isDatasetVisible(index)
  )
  const extremes = extremesOf(data.datasets[shown])
  if (!extremes) return []
  const { borderColor, data: values } = data.datasets[shown]
  const marker = (index: number, direction: Direction) => {
    const { x, y } = chart.getDatasetMeta(shown).data[index]
    const amount = formatCurrencyWithSymbol(values[index] as number)
    ctx.font = `600 11px ${Chart.defaults.font.family}`
    const { width } = ctx.measureText(amount)
    const left = Math.min(Math.max(x - width / 2, chartArea.left), chartArea.right - width)
    const ends = [y - direction * MARKER_RADIUS, y + direction * (LABEL_OFFSET + LABEL_HEIGHT)]
    const box = { left, top: Math.min(...ends), bottom: Math.max(...ends) }
    return { ...box, x, y, index, amount, color: String(borderColor), direction }
  }
  return [marker(extremes.high, ABOVE), marker(extremes.low, BELOW)]
}

type ExtremeMarker = ReturnType<typeof markersOf>[number]

const drawTick = (ctx: CanvasRenderingContext2D, { x, y, direction }: ExtremeMarker) => {
  strokeVerticalLine(ctx, x, y + direction * TICK_START, y + direction * TICK_END)
}

export const drawDot = (
  ctx: CanvasRenderingContext2D,
  { x, y }: Pick<ExtremeMarker, 'x' | 'y'>,
  color: string
) => {
  ctx.lineWidth = 2
  ctx.fillStyle = chartTheme.value.surface
  ctx.strokeStyle = color
  ctx.beginPath()
  ctx.arc(x, y, MARKER_RADIUS, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
}

export const drawHaloText = (ctx: CanvasRenderingContext2D, { text, x, y, color }: HaloText) => {
  ctx.lineJoin = 'round'
  ctx.lineWidth = 3
  ctx.strokeStyle = chartTheme.value.surface
  ctx.strokeText(text, x, y)
  ctx.fillStyle = color
  ctx.fillText(text, x, y)
}

const drawLabel = (ctx: CanvasRenderingContext2D, marker: ExtremeMarker) => {
  const { amount: text, left: x, direction } = marker
  const y = marker.y + direction * LABEL_OFFSET
  ctx.textAlign = 'left'
  ctx.textBaseline = direction === ABOVE ? 'bottom' : 'top'
  drawHaloText(ctx, { text, x, y, color: chartTheme.value.ink })
}

export const rangeExtremes: Plugin = {
  id: 'rangeExtremes',
  afterDatasetsDraw(chart) {
    const { ctx } = chart
    const hovered = chart.tooltip?.getActiveElements()[0]?.index
    ctx.save()
    markersOf(chart).forEach(marker => {
      drawTick(ctx, marker)
      if (marker.index !== hovered) drawDot(ctx, marker, marker.color)
      drawLabel(ctx, marker)
    })
    ctx.restore()
  },
}
