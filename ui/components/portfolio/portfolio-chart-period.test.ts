import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import { Chart, type ChartConfiguration, type Plugin } from 'chart.js'
import PortfolioChart from './portfolio-chart.vue'
import ChartEarnedMarks from './chart-earned-marks.vue'
import ChartPeriodLayer from './chart-period-layer.vue'
import type { ChartDataPoint } from '../../composables/use-portfolio-chart'
import { STORAGE_KEYS } from '../../constants'
import { innerScale } from '../../plugins/inner-scale'
import { fakeChart } from '../../tests/fixtures'

vi.mock('chart.js', async importOriginal => {
  const actual = await importOriginal<typeof import('chart.js')>()
  const mockChart: any = vi.fn().mockImplementation(function () {
    return { destroy: vi.fn(), update: vi.fn(), draw: vi.fn(), data: null, options: null }
  })
  mockChart.register = vi.fn()
  mockChart.defaults = {
    font: {},
    plugins: {
      legend: {
        labels: {
          generateLabels: () => [
            { text: 'Total Value', fontColor: 'black', fillStyle: 'blue', strokeStyle: 'blue' },
          ],
        },
      },
    },
  }
  return { ...actual, Chart: mockChart }
})

enableAutoUnmount(afterEach)

vi.spyOn(window, 'getComputedStyle').mockImplementation(
  element => ({ color: (element as HTMLElement).style.color }) as CSSStyleDeclaration
)

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

const DAYS: ChartDataPoint = {
  labels: ['2026-01-01', '2026-01-11', '2026-01-21'],
  totalValues: [1000, 1100, 1250],
  withoutEarnings: [1000, 1090, 1225],
  profitValues: [100, 110, 125],
  xirrValues: [4, 5, 6],
  earningsValues: [10, 11, 12],
  extremes: { low: 0, high: 2 },
  profitExtremes: { low: 0, high: 2 },
}

const HOURS: ChartDataPoint = {
  ...DAYS,
  labels: ['2026-01-21T09:00:00', '2026-01-21T12:00:00', '2026-01-21T15:00:00'],
}

const COMPARED = {
  labels: DAYS.labels,
  portfolioValues: [0, 2, 3],
  benchmarks: [{ key: 'vwce', label: 'VWCE', color: 'teal', values: [0, 1, 2] }],
}

const PERIOD = { from: '2026-01-03', to: '2026-01-11' }

const FAKE_CHART = fakeChart()

const chartConfig = () => vi.mocked(Chart).mock.calls[0][1] as unknown as ChartConfiguration<'line'>

const options = (): any => chartConfig().options

const chartInstance = () => vi.mocked(Chart).mock.results[0].value

const datasets = () =>
  chartConfig().data.datasets as unknown as { rangeExtremes?: unknown; fill?: unknown }[]

const veil = () =>
  (chartConfig().plugins ?? []).find(plugin => plugin.id === 'periodVeil') as Plugin<'line'>

const mountChart = async (props: Record<string, unknown> = {}) => {
  const wrapper = mount(PortfolioChart, {
    props: { data: DAYS, ...props },
    attachTo: document.body,
  })
  await nextTick()
  return wrapper
}

const showFrame = async () => {
  veil().afterRender?.(FAKE_CHART, {}, {})
  await nextTick()
}

const mouseDrag = (target: Element, from: number, to: number) => {
  const press = { bubbles: true, clientY: 100, pointerId: 1, pointerType: 'mouse', button: 0 }
  target.dispatchEvent(new PointerEvent('pointerdown', { ...press, clientX: from }))
  target.dispatchEvent(new PointerEvent('pointermove', { ...press, buttons: 1, clientX: to }))
  target.dispatchEvent(new PointerEvent('pointerup', { ...press, clientX: to }))
}

const giveWayToLayer = async (wrapper: VueWrapper) => {
  wrapper.findComponent(ChartPeriodLayer).vm.$emit('legend', true)
  await nextTick()
}

describe('PortfolioChart period selection', () => {
  it('should hand the period veil to the chart', async () => {
    await mountChart()

    expect(veil()).toBeDefined()
  })

  it('should hide the dates under the plot while a period is drawn', async () => {
    await mountChart({ period: PERIOD })

    expect((chartConfig().options?.scales?.x?.ticks as { color: string }).color).toBe('transparent')
  })

  it('should hide the high and low marks while a period is drawn', async () => {
    await mountChart({ period: PERIOD })

    expect(datasets().some(dataset => dataset.rangeExtremes)).toBe(false)
  })

  it('should lay the period layer over a chart of whole days', async () => {
    const wrapper = await mountChart()
    await showFrame()

    expect(wrapper.findComponent(ChartPeriodLayer).exists()).toBe(true)
  })

  it('should leave an intraday chart without the period layer', async () => {
    const wrapper = await mountChart({ data: HOURS })
    await showFrame()

    expect(wrapper.findComponent(ChartPeriodLayer).exists()).toBe(false)
  })

  it('should leave a view shorter than two days without the period layer', async () => {
    const wrapper = await mountChart({ data: { ...DAYS, labels: ['2026-01-20', '2026-01-21'] } })
    await showFrame()

    expect(wrapper.findComponent(ChartPeriodLayer).exists()).toBe(false)
  })

  it('should draw a period across a drag over whole days', async () => {
    const wrapper = await mountChart()
    await showFrame()
    mouseDrag(wrapper.element, 72, 200)

    expect(wrapper.emitted('update:period')?.[0]).toEqual([PERIOD])
  })

  it('should let a pinch zoom the page from the chart', async () => {
    const wrapper = await mountChart()

    expect(wrapper.get('[data-testid="summary-chart"]').classes()).toContain('touch-pinch-zoom')
  })

  it('should ignore a drag across an intraday chart', async () => {
    const wrapper = await mountChart({ data: HOURS })
    await showFrame()
    mouseDrag(wrapper.element, 72, 200)

    expect(wrapper.emitted('update:period')).toBeUndefined()
  })

  it('should redraw the chart when the period moves', async () => {
    const wrapper = await mountChart({ period: PERIOD })
    await wrapper.setProps({ period: { from: '2026-01-05', to: '2026-01-15' } })

    expect(chartInstance().draw).toHaveBeenCalled()
  })

  it('should pass a cleared period up to the page', async () => {
    const wrapper = await mountChart({ period: PERIOD })
    await showFrame()
    await wrapper.get('[data-testid="period-clear"]').trigger('click')

    expect(wrapper.emitted('update:period')?.[0]).toEqual([null])
  })

  it('should pass a zoom from the period layer up to the page', async () => {
    const wrapper = await mountChart({ period: PERIOD })
    await showFrame()
    await wrapper.get('[data-testid="period-zoom"]').trigger('click')

    expect(wrapper.emitted('zoom')).toHaveLength(1)
  })

  it('should pass the way back from a zoom up to the page', async () => {
    const wrapper = await mountChart({ backLabel: '1Y' })
    await showFrame()
    await wrapper.get('[data-testid="period-back"]').trigger('click')

    expect(wrapper.emitted('back')).toHaveLength(1)
  })

  it('should make the legend transparent while it gives way to the period', async () => {
    const wrapper = await mountChart({ period: PERIOD })
    await showFrame()
    await giveWayToLayer(wrapper)
    const labels = chartInstance().options.plugins.legend.labels.generateLabels(FAKE_CHART)

    expect(labels[0]).toMatchObject({
      fontColor: 'transparent',
      fillStyle: 'transparent',
      strokeStyle: 'transparent',
    })
  })

  it('should not hide a series from a legend that gives way to the period', async () => {
    const wrapper = await mountChart({ period: PERIOD })
    await showFrame()
    await giveWayToLayer(wrapper)
    chartInstance().options.plugins.legend.onClick(null, { datasetIndex: 0 })
    await nextTick()

    expect(chartInstance().data.datasets[0].hidden).toBe(false)
  })
})

describe('PortfolioChart earnings', () => {
  const hideEarned = () => localStorage.setItem(STORAGE_KEYS.SUMMARY_CHART_HIDDEN, '["earned"]')

  const marksOf = async (props: Record<string, unknown> = {}) => {
    const wrapper = await mountChart({ added: 200, ...props })
    await showFrame()
    return wrapper.findComponent(ChartEarnedMarks)
  }

  it('should draw the value without the earnings as a dashed line', async () => {
    await mountChart()

    expect(datasets()[1]).toMatchObject({
      label: 'Earned',
      data: DAYS.withoutEarnings,
      borderDash: [5, 4],
      pointStyle: 'rect',
    })
  })

  it('should shade a gain green and a loss red between the dashed line and the value', async () => {
    await mountChart()

    expect(datasets().map(({ fill }) => fill)).toEqual([
      false,
      { target: 0, above: 'var(--color-loss-step-1)', below: 'var(--color-gain-step-1)' },
      undefined,
      undefined,
      undefined,
    ])
  })

  it('should shade the area under the total value once earned is off', async () => {
    hideEarned()
    await mountChart()

    expect(datasets()[0].fill).toBe(true)
  })

  it('should keep every line visible over the shaded area', async () => {
    await mountChart()

    expect(options().plugins.filler.drawTime).toBe('beforeDatasetsDraw')
  })

  it.each([
    ['what was earned by the day under the pointer', 1100, 1110, '−€10.00'],
    ['that nothing was earned on the first day', 31041.34, 31041.34 - 9782.65 + 9782.65, '€0.00'],
  ])('should tell %s', async (_, value, without, amount) => {
    await mountChart({ data: { ...DAYS, totalValues: [value] } })
    const point = { dataIndex: 0, parsed: { y: without }, dataset: datasets()[1] }

    expect(options().plugins.tooltip.callbacks.label(point)).toBe(` Earned  ${amount}`)
  })

  it('should measure the marks at the end of both lines', async () => {
    expect((await marksOf()).props()).toMatchObject({ value: 1250, without: 1225, added: 200 })
  })

  it('should make room for the marks beside the plot', async () => {
    await marksOf()

    expect(options().layout.padding.right).toBe(124)
  })

  it.each([
    ['wait with the marks until the added money is known', { added: undefined }, 124],
    ['hide the marks but keep their room while a period is drawn', { period: PERIOD }, 124],
    ['leave out the marks while comparing', { data: COMPARED }, 6],
  ])('should %s', async (_, props, room) => {
    const marks = await marksOf(props)

    expect([marks.exists(), options().layout.padding.right]).toEqual([false, room])
  })

  it('should keep room for only the last dot once earned is off', async () => {
    hideEarned()
    const marks = await marksOf()

    expect([marks.exists(), options().layout.padding.right]).toEqual([false, 6])
  })
})

describe('PortfolioChart on a phone', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => Object.assign(new EventTarget(), { matches: true }))
  })

  it('should write the amounts inside the plot', async () => {
    await mountChart()

    expect([options().scales.y.display, chartConfig().plugins]).toEqual([
      false,
      expect.arrayContaining([innerScale]),
    ])
  })

  it.each([
    ['a band above the plot for the highest amount and the period buttons', {}, 38],
    ['one more row for the way back from a zoom', { backLabel: '1Y' }, 70],
  ])('should keep %s', async (_, props, top) => {
    await mountChart(props)

    expect(options().layout.padding).toEqual({ top, left: 14, right: 14 })
  })

  it('should draw the dot under the finger whole where a line meets the edge of the plot', async () => {
    await mountChart()
    const { hoverRadius, hoverBorderWidth } = options().elements.point

    expect(options().clip).toBe(hoverRadius + hoverBorderWidth / 2)
  })

  it.each([
    ['the only date', ['2026-01-01'], 'start'],
    ['the first and the last date', DAYS.labels, 'inner'],
  ])('should keep %s on the screen', async (_, labels, align) => {
    await mountChart({ data: { ...DAYS, labels } })

    expect(options().scales.x.ticks.align).toBe(align)
  })

  it('should let the percent scale stand at the edge of the screen', async () => {
    localStorage.setItem(STORAGE_KEYS.SUMMARY_CHART_HIDDEN, '[]')
    await mountChart()

    expect(options().layout.padding.right).toBe(0)
  })

  it.each([
    ['leave the names of the lines to the buttons', {}, false],
    ['name the compared lines under the plot', { data: COMPARED }, true],
  ])('should %s', async (_, props, display) => {
    await mountChart(props)

    expect(options().plugins.legend.display).toBe(display)
  })

  it.each([
    ['four dates from the first to the last', '', [0, 2, 4, 6]],
    ['three moments of an intraday chart', 'T09:05:00', [0, 3, 6]],
  ])('should name %s', async (_, time, named) => {
    const labels = Array.from({ length: 7 }, (_, index) => `2026-01-1${index}${time}`)
    await mountChart({ data: { ...DAYS, labels } })
    const axis = { ticks: labels.map((_, value) => ({ value })) }
    options().scales.x.afterBuildTicks(axis)

    expect(axis.ticks.map(({ value }) => value)).toEqual(named)
  })

  it('should leave out the marks', async () => {
    const wrapper = await mountChart({ added: 200 })
    await showFrame()

    expect(wrapper.findComponent(ChartEarnedMarks).exists()).toBe(false)
  })
})
