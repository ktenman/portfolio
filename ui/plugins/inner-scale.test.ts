import { describe, expect, it } from 'vitest'
import type { Scale } from 'chart.js'
import type { RangeExtremes } from '../composables/use-portfolio-chart'
import { fakeChart } from '../tests/fixtures'
import { edgeDates, innerScale, roomForLabels } from './inner-scale'

interface Drawing {
  display?: boolean
  percentWidth?: number
  rangeExtremes?: RangeExtremes
  amounts?: number[]
  line?: (x: number) => number
}

const skip = () => undefined

const draw = ({
  display = false,
  percentWidth = 0,
  rangeExtremes,
  amounts,
  line,
}: Drawing = {}) => {
  const lines: number[][] = []
  const texts: [string, number, number][] = []
  const chart = fakeChart({
    width: 390,
    chartArea: { left: 14, right: 376, top: 20, bottom: 268 },
    ctx: {
      save: skip,
      restore: skip,
      beginPath: skip,
      stroke: skip,
      strokeText: skip,
      measureText: (text: string) => ({ width: text.length * 6 }),
      moveTo: (x: number, y: number) => lines.push([x, y]),
      lineTo: (x: number, y: number) => lines[lines.length - 1].push(x, y),
      fillText: (...text: [string, number, number]) => texts.push(text),
    },
    scales: {
      y: {
        options: { display },
        ticks: (amounts ?? [100, 120, 140]).map(value => ({ value, label: `€${value}K` })),
        getPixelForValue: (value: number) => 508 - value * 3,
      },
      y1: { width: percentWidth },
    },
    data: { datasets: [{ rangeExtremes, data: [90, 100, 150] }] },
    isDatasetVisible: () => true,
    getDatasetMeta: () => ({
      data: [
        { x: 30, y: 180 },
        { x: 200, y: 150 },
        { x: 376, y: 58 },
      ],
    }),
    getSortedVisibleDatasetMetas: () => [
      { dataset: { interpolate: ({ x }: { x: number }) => line && { x, y: line(x) } } },
    ],
  })
  innerScale.beforeDatasetsDraw?.(chart, { cancelable: true }, {})
  innerScale.afterDatasetsDraw?.(chart, {}, {}, false)
  return { lines, texts, amounts: texts.map(([text]) => text) }
}

const layOut = (...heights: number[]) => {
  const axis = {
    ticks: [500, 1000, 1500, 2000, 2500].map(value => ({ value })),
    determineDataLimits: () => Object.assign(axis, { min: 1000, max: 2000 }),
  } as unknown as Scale
  heights.forEach(height => roomForLabels(Object.assign(axis, { height })))
  return axis
}

describe('innerScale', () => {
  it('should draw the line of each amount from edge to edge', () => {
    expect(draw().lines).toEqual([
      [0, 208.5, 390, 208.5],
      [0, 148.5, 390, 148.5],
      [0, 88.5, 390, 88.5],
    ])
  })

  it('should end the lines before the percent scale', () => {
    expect(draw({ percentWidth: 34 }).lines[0]).toEqual([0, 208.5, 376, 208.5])
  })

  it('should write each amount above its line, clear of the edge of a period', () => {
    expect(draw().texts).toEqual([
      ['€100K', 24, 203],
      ['€120K', 24, 143],
      ['€140K', 24, 83],
    ])
  })

  it('should leave out an amount that a drawn line runs along', () => {
    expect(draw({ line: x => (x < 24 ? 300 : 140) }).amounts).toEqual(['€100K', '€140K'])
  })

  it('should keep the amounts that a steep line only crosses', () => {
    expect(draw({ line: x => 460 - 8.2 * x }).amounts).toEqual(['€100K', '€120K', '€140K'])
  })

  it('should leave out an amount that would run into the lowest value, and its line', () => {
    const { amounts, lines } = draw({ rangeExtremes: { low: 0, high: 2 } })

    expect([amounts, lines.length]).toEqual([['€120K', '€140K'], 2])
  })

  it('should keep the amounts beside a lowest value further right', () => {
    const { amounts } = draw({ rangeExtremes: { low: 1, high: 2 } })

    expect(amounts).toEqual(['€100K', '€120K', '€140K'])
  })

  it('should keep the band above the plot free for the period buttons', () => {
    expect(draw({ amounts: [140, 160] }).amounts).toEqual(['€140K'])
  })

  it('should draw nothing while the scale stands beside the plot', () => {
    expect(draw({ display: true })).toEqual({ lines: [], texts: [], amounts: [] })
  })
})

describe('roomForLabels', () => {
  it('should leave 34 px below the lowest value by the height of the last layout pass', () => {
    const { min, max } = layOut(300, 234)

    expect([min, max]).toEqual([830, 2000])
  })

  it('should drop the steps outside that room', () => {
    expect(layOut(234).ticks.map(({ value }) => value)).toEqual([1000, 1500, 2000])
  })
})

describe('edgeDates', () => {
  it.each([
    ['the first and the last date with the others spread between', 92, [0, 30, 61, 91]],
    ['every date of a short chart once', 3, [0, 1, 2]],
  ])('should name %s', (_, length, named) => {
    const axis = { ticks: Array.from({ length }, (_, value) => ({ value })) } as Scale
    edgeDates(4)(axis)

    expect(axis.ticks.map(({ value }) => value)).toEqual(named)
  })
})
