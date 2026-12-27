import { describe, it, expect, vi, beforeEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { Chart, type ChartConfiguration } from 'chart.js'
import PortfolioChart from './portfolio-chart.vue'
import { CHART_COLORS, CHART_COLORS_DARK } from '../../constants/chart-colors'
import { useTheme } from '../../composables/use-theme'
import { STORAGE_KEYS } from '../../constants'
import { SettingName } from '../../models/generated/domain-models'
import { preferencesService } from '../../services/api'
import { rangeExtremes } from '../../plugins/chart'

vi.mock('../../services/api', () => ({ preferencesService: { saveSetting: vi.fn() } }))

vi.mock('chart.js', async importOriginal => {
  const actual = await importOriginal<typeof import('chart.js')>()
  const mockChart: any = vi.fn().mockImplementation(function () {
    return { destroy: vi.fn(), update: vi.fn(), data: null, options: null }
  })
  mockChart.register = vi.fn()
  mockChart.defaults = { font: {} }

  return { ...actual, Chart: mockChart }
})

vi.mock('../../utils/formatters', async importOriginal => ({
  ...(await importOriginal<typeof import('../../utils/formatters')>()),
  formatDate: vi.fn((date: string) => {
    const d = new Date(date)
    return `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`
  }),
  formatDateTime: vi.fn((date: string) => {
    const d = new Date(date)
    return `${d.getDate()}.${d.getMonth() + 1} ${d.getHours()}:${d.getMinutes()}`
  }),
}))

describe('PortfolioChart', () => {
  const mockChartData = {
    labels: ['2023-12-29', '2023-12-30', '2023-12-31'],
    totalValues: [45000, 47500, 50000],
    withoutEarnings: [45000, 48500, 49000],
    profitValues: [4000, 3000, 5000],
    xirrValues: [10.5, 11.2, 12.0],
    earningsValues: [2500, 2750, 3000],
    extremes: { low: 0, high: 2 },
    profitExtremes: { low: 1, high: 2 },
  }

  const createWrapper = async (props = {}) => {
    const wrapper = mount(PortfolioChart, {
      props: {
        data: mockChartData,
        ...props,
      },
    })
    await nextTick()
    return wrapper
  }

  const chartConfig = (call = 0) =>
    vi.mocked(Chart).mock.calls[call][1] as unknown as ChartConfiguration<'line'>

  const hideLines = (...keys: string[]) =>
    localStorage.setItem(STORAGE_KEYS.SUMMARY_CHART_HIDDEN, JSON.stringify(keys))

  const chartData = () => chartConfig().data
  const chartOptions = (): any => chartConfig().options

  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    useTheme().theme.value = 'light'
  })

  describe('data transformation', () => {
    it('should render chart when data is provided', async () => {
      const wrapper = await createWrapper()

      expect(wrapper.find('canvas').exists()).toBe(true)
      expect(Chart).toHaveBeenCalled()
    })

    it('should not render chart when data is null', async () => {
      const wrapper = await createWrapper({ data: null })

      expect(wrapper.find('canvas').exists()).toBe(false)
      expect(Chart).not.toHaveBeenCalled()
    })

    it('should format labels using formatDate', async () => {
      await createWrapper()

      expect(chartData().labels).toEqual(['29.12.2023', '30.12.2023', '31.12.2023'])
    })

    it('should format intraday labels with the time of day', async () => {
      await createWrapper({
        data: { ...mockChartData, labels: ['2023-12-31T09:05:00', '2023-12-31T09:10:00'] },
      })

      expect(chartData().labels).toEqual(['31.12 9:5', '31.12 9:10'])
    })

    it('should create correct datasets structure', async () => {
      await createWrapper()
      const datasets = chartData().datasets

      expect(datasets).toHaveLength(5)
      expect(datasets[0]).toMatchObject({
        label: 'Total Value',
        borderColor: CHART_COLORS[0],
        data: mockChartData.totalValues,
        yAxisID: 'y',
      })
      expect(datasets[2]).toMatchObject({
        label: 'Total Profit',
        borderColor: CHART_COLORS[1],
        data: mockChartData.profitValues,
        yAxisID: 'y',
      })
      expect(datasets[3]).toMatchObject({
        label: 'XIRR Annual Return',
        borderColor: CHART_COLORS[3],
        data: mockChartData.xirrValues,
        yAxisID: 'y1',
      })
      expect(datasets[4]).toMatchObject({
        label: 'Earnings Per Month',
        borderColor: CHART_COLORS[5],
        data: mockChartData.earningsValues,
        yAxisID: 'y',
      })
    })

    it('should hand the range extremes to the total value series', async () => {
      await createWrapper()

      expect(chartData().datasets[0]).toMatchObject({ rangeExtremes: { low: 0, high: 2 } })
    })

    it('should hand the profit extremes to the total profit series', async () => {
      await createWrapper()

      expect(chartData().datasets[2]).toMatchObject({ rangeExtremes: { low: 1, high: 2 } })
    })
  })

  describe('chart configuration', () => {
    it('should pass correct options to chart', async () => {
      await createWrapper()
      const options = chartOptions()

      expect(options.responsive).toBe(true)
      expect(options.animation).toBe(false)
      expect(options.interaction.mode).toBe('index')
      expect(options.interaction.intersect).toBe(false)
    })

    it('should configure dual y-axes correctly', async () => {
      await createWrapper()
      const options = chartOptions()

      expect(options.scales.y.position).toBe('left')
      expect(options.scales.y1.position).toBe('right')
      expect(options.scales.y1.grid.drawOnChartArea).toBe(false)
    })

    it('should label the left axis with compact euro amounts', async () => {
      await createWrapper()

      expect(chartOptions().scales.y.ticks.callback(50000)).toBe('€50K')
    })

    it('should label the right axis with percentages', async () => {
      await createWrapper()

      expect(chartOptions().scales.y1.ticks.callback(12)).toBe('12%')
    })

    it('should round away floating point noise in right axis ticks', async () => {
      await createWrapper()

      expect(chartOptions().scales.y1.ticks.callback(19.700000000000003)).toBe('19.7%')
    })

    it('should place the legend below the plot', async () => {
      await createWrapper()

      expect(chartOptions().plugins.legend.position).toBe('bottom')
    })

    it('should draw horizontal gridlines only', async () => {
      await createWrapper()

      expect(chartOptions().scales.x.grid.display).toBe(false)
    })

    it('should limit ticks on axes', async () => {
      await createWrapper()
      const scales = chartOptions().scales

      expect(scales.x.ticks.maxTicksLimit).toBe(5)
      expect(scales.y.ticks.maxTicksLimit).toBe(8)
      expect(scales.y1.ticks.maxTicksLimit).toBe(8)
    })

    it('should draw the range extremes over the datasets', async () => {
      await createWrapper()

      expect(chartConfig().plugins).toContain(rangeExtremes)
    })

    it('should fill the space the page gives it', async () => {
      await createWrapper()

      expect(chartOptions().maintainAspectRatio).toBe(false)
    })

    it('should draw monotone curves so extremes stay on their points', async () => {
      await createWrapper()

      expect(chartOptions().elements.line.cubicInterpolationMode).toBe('monotone')
    })

    it('should not add room when the range has no extremes to mark', async () => {
      await createWrapper({ data: { ...mockChartData, extremes: null } })

      expect(chartOptions().scales.y.grace).toBe(0)
    })

    it('should leave room around the value line for the extreme labels', async () => {
      await createWrapper()

      expect(chartOptions().scales.y.grace).toBe('10%')
    })

    it('should reserve room under the plot for the low extreme label', async () => {
      await createWrapper()

      expect(chartOptions().scales.x.grid.tickLength).toBe(25)
    })
  })

  describe('chart lifecycle', () => {
    it('should update the chart in place when the data changes', async () => {
      const wrapper = await createWrapper()
      const instance = vi.mocked(Chart).mock.results[0].value

      await wrapper.setProps({ data: { ...mockChartData, totalValues: [1, 2, 3] } })
      await nextTick()

      expect(Chart).toHaveBeenCalledTimes(1)
      expect(instance.update).toHaveBeenCalled()
      expect(instance.data.datasets[0].data).toEqual([1, 2, 3])
    })

    it('should keep legend-hidden series hidden when the data changes', async () => {
      hideLines('xirrAnnualReturn')
      const wrapper = await createWrapper()
      const instance = vi.mocked(Chart).mock.results[0].value

      await wrapper.setProps({ data: { ...mockChartData, totalValues: [1, 2, 3] } })
      await nextTick()

      expect(instance.data.datasets[3].hidden).toBe(true)
    })

    it('should keep a legend-hidden series hidden after a remount', async () => {
      hideLines()
      const wrapper = await createWrapper()
      chartOptions().plugins.legend.onClick(null, { datasetIndex: 1 })
      await nextTick()
      wrapper.unmount()

      await createWrapper()

      expect(chartConfig(1).data.datasets.map(dataset => dataset.hidden)).toEqual([
        false,
        true,
        false,
        false,
        false,
      ])
    })

    it('should show a hidden series again when its legend item is clicked', async () => {
      hideLines('totalProfit')
      await createWrapper()

      chartOptions().plugins.legend.onClick(null, { datasetIndex: 2 })
      await nextTick()

      expect(localStorage.getItem(STORAGE_KEYS.SUMMARY_CHART_HIDDEN)).toBe('[]')
    })

    it('should save a series hidden from the legend', async () => {
      hideLines()
      await createWrapper()

      chartOptions().plugins.legend.onClick(null, { datasetIndex: 3 })
      await flushPromises()

      expect(preferencesService.saveSetting).toHaveBeenCalledWith(
        SettingName.SUMMARY_HIDDEN_SERIES,
        ['xirrAnnualReturn']
      )
    })

    it('should redraw every series in its dark counterpart when the scheme turns dark', async () => {
      await createWrapper()
      const instance = vi.mocked(Chart).mock.results[0].value

      useTheme().theme.value = 'dark'
      await nextTick()

      expect(
        instance.data.datasets.map((dataset: { borderColor: string }) => dataset.borderColor)
      ).toEqual(expect.arrayContaining([0, 1, 3, 5].map(index => CHART_COLORS_DARK[index])))
    })

    it('should destroy the chart when the component unmounts', async () => {
      const wrapper = await createWrapper()
      const instance = vi.mocked(Chart).mock.results[0].value

      wrapper.unmount()

      expect(instance.destroy).toHaveBeenCalled()
    })
  })

  describe('empty data handling', () => {
    it('should handle empty arrays gracefully', async () => {
      const emptyData = {
        labels: [],
        totalValues: [],
        withoutEarnings: [],
        profitValues: [],
        xirrValues: [],
        earningsValues: [],
        extremes: null,
        profitExtremes: null,
      }

      await createWrapper({ data: emptyData })

      expect(chartData().labels).toEqual([])
      expect(chartData().datasets).toHaveLength(5)
      chartData().datasets.forEach(dataset => {
        expect(dataset.data).toEqual([])
      })
    })
  })

  describe('performance mode', () => {
    const mockPerformanceData = {
      labels: ['2023-12-29', '2023-12-30', '2023-12-31'],
      portfolioValues: [null, 0, 1.4],
      benchmarks: [
        { key: 'sp500', label: 'S&P 500', color: CHART_COLORS[1], values: [null, 0, 2.1] },
      ],
    }

    it('should render two percentage datasets in performance mode', async () => {
      await createWrapper({ data: mockPerformanceData })
      const datasets = chartData().datasets

      expect(datasets).toHaveLength(2)
      expect(datasets[0]).toMatchObject({
        label: 'Portfolio',
        borderColor: CHART_COLORS[0],
        data: mockPerformanceData.portfolioValues,
        yAxisID: 'y',
      })
      expect(datasets[1]).toMatchObject({
        label: 'S&P 500',
        borderColor: CHART_COLORS[1],
        data: mockPerformanceData.benchmarks[0].values,
        yAxisID: 'y',
      })
    })

    it('should render one dataset per selected benchmark with its own color', async () => {
      const vwceValues = [null, 0, 3.4]
      await createWrapper({
        data: {
          ...mockPerformanceData,
          benchmarks: [
            ...mockPerformanceData.benchmarks,
            { key: 'vwce', label: 'VWCE', color: CHART_COLORS[3], values: vwceValues },
          ],
        },
      })
      const datasets = chartData().datasets

      expect(datasets).toHaveLength(3)
      expect(datasets[2]).toMatchObject({
        label: 'VWCE',
        borderColor: CHART_COLORS[3],
        data: vwceValues,
        yAxisID: 'y',
      })
    })

    it('should hide the right axis in performance mode', async () => {
      hideLines()
      await createWrapper({ data: mockPerformanceData })

      expect(chartOptions().scales.y1.display).toBe(false)
    })

    it('should format the left axis as percentages in performance mode', async () => {
      await createWrapper({ data: mockPerformanceData })

      expect(chartOptions().scales.y.ticks.callback(12)).toBe('12%')
    })

    it('should format tooltips as percentages in performance mode', async () => {
      await createWrapper({ data: mockPerformanceData })
      const label = chartOptions().plugins.tooltip.callbacks.label({
        parsed: { y: 5.25 },
        dataset: { label: 'Portfolio', yAxisID: 'y' },
      })

      expect(label).toContain('%')
    })

    it('should tell the annual return as a percentage beside the amounts', async () => {
      await createWrapper()
      const label = chartOptions().plugins.tooltip.callbacks.label({
        parsed: { y: 5.25 },
        dataset: { label: 'XIRR Annual Return', yAxisID: 'y1' },
      })

      expect(label).toBe(' XIRR Annual Return  5.25%')
    })

    it('should show the right axis while XIRR is shown', async () => {
      hideLines()
      await createWrapper()

      expect(chartOptions().scales.y1.display).toBe(true)
    })

    it('should hide the right axis together with XIRR', async () => {
      hideLines('xirrAnnualReturn')
      await createWrapper()

      expect(chartOptions().scales.y1.display).toBe(false)
    })

    it('should hide a stored benchmark series in performance mode', async () => {
      hideLines('sp500')

      await createWrapper({ data: mockPerformanceData })

      expect(chartData().datasets.map(dataset => dataset.hidden)).toEqual([false, true])
    })

    it('should not add room for extreme labels in performance mode', async () => {
      await createWrapper({ data: mockPerformanceData })

      expect(chartOptions().scales.y.grace).toBe(0)
    })

    it('should not reserve room under the plot in performance mode', async () => {
      await createWrapper({ data: mockPerformanceData })

      expect(chartOptions().scales.x.grid.tickLength).toBe(8)
    })
  })
})
