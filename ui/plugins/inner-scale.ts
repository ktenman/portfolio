import { Chart, type LineElement, type Plugin, type Point, type Scale } from 'chart.js'
import { chartTheme, drawHaloText, markersOf } from './chart'

const ROOM = 34
const LIFT = 5
const TEXT_HEIGHT = 11
const INDENT = 10
const SAMPLES = [0, 0.25, 0.5, 0.75, 1]

const amountsOf = (chart: Chart) => {
  const { ctx, chartArea } = chart
  const { y: scale } = chart.scales
  if (scale.options.display) return []
  const x = chartArea.left + INDENT
  const markers = markersOf(chart)
  const lines = chart.getSortedVisibleDatasetMetas()
  ctx.font = `11px ${Chart.defaults.font.family}`
  return scale.ticks.flatMap(({ value, label }) => {
    const text = String(label)
    const y = scale.getPixelForValue(value)
    const top = y - LIFT - TEXT_HEIGHT
    const { width } = ctx.measureText(text)
    const isCrossed = (line: LineElement) => (share: number) => {
      const point = line.interpolate({ x: x + share * width, y }, 'x') as Point | undefined
      return Number(point?.y) > top && Number(point?.y) < y
    }
    const fits =
      top >= chartArea.top &&
      !markers.some(marker => marker.left < x + width && marker.top < y && marker.bottom > top) &&
      !lines.some(({ dataset }) => SAMPLES.filter(isCrossed(dataset as LineElement)).length > 2)
    return fits ? [{ text, x, y }] : []
  })
}

export const innerScale: Plugin = {
  id: 'innerScale',
  beforeDatasetsDraw(chart) {
    const { ctx, chartArea, scales, width } = chart
    ctx.save()
    ctx.lineWidth = 1
    ctx.strokeStyle = chartTheme.value.grid
    amountsOf(chart).forEach(amount => {
      const y = Math.round(amount.y) + 0.5
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(scales.y1.width ? chartArea.right : width, y)
      ctx.stroke()
    })
    ctx.restore()
  },
  afterDatasetsDraw(chart) {
    const { ctx } = chart
    ctx.save()
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    amountsOf(chart).forEach(({ text, x, y }) =>
      drawHaloText(ctx, { text, x, y: y - LIFT, color: chartTheme.value.label })
    )
    ctx.restore()
  },
}

export const roomForLabels = (axis: Scale) => {
  axis.determineDataLimits()
  axis.min -= ((axis.max - axis.min) * ROOM) / (axis.height - ROOM)
  axis.ticks = axis.ticks.filter(({ value }) => value >= axis.min && value <= axis.max)
}

export const edgeDates = (count: number) => (axis: Scale) => {
  const step = (axis.ticks.length - 1) / (count - 1)
  const named = Array.from({ length: count }, (_, index) => Math.round(index * step))
  axis.ticks = axis.ticks.filter((_, index) => named.includes(index))
}
