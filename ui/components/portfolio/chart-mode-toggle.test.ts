import { beforeEach, describe, it, expect, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import ChartModeToggle from './chart-mode-toggle.vue'
import { useTheme } from '../../composables/use-theme'
import { STORAGE_KEYS } from '../../constants'
import { SettingName } from '../../models/generated/domain-models'
import { preferencesService } from '../../services/api'

const { DARK_SWATCH } = vi.hoisted(() => ({ DARK_SWATCH: 'rgb(1, 2, 3)' }))

vi.mock('../../constants/chart-colors', async importOriginal => ({
  ...(await importOriginal<typeof import('../../constants/chart-colors')>()),
  schemeColor: (color: string, dark: boolean) => (dark ? DARK_SWATCH : color),
}))
vi.mock('../../services/api', () => ({ preferencesService: { saveSetting: vi.fn() } }))

const createWrapper = (comparing = false) => mount(ChartModeToggle, { props: { comparing } })

const labels = (wrapper: VueWrapper, chips: string) =>
  wrapper.findAll(chips).map(chip => chip.text())

const pressedLabels = (wrapper: VueWrapper) => labels(wrapper, '[aria-pressed="true"]')

const tap = (wrapper: VueWrapper, label: string) =>
  wrapper
    .findAll('button')
    .find(chip => chip.text() === label)!
    .trigger('click')

describe('ChartModeToggle', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
    useTheme().theme.value = 'light'
  })

  it('should name both chip groups', () => {
    const groups = createWrapper().findAll('[role="group"]')

    expect(groups.map(group => group.attributes('aria-label'))).toEqual(['Show', 'Compare'])
  })

  it('should render one chip per line but the total value, and one per benchmark', () => {
    expect(labels(createWrapper(), 'button')).toEqual([
      'Earned',
      'Profit',
      'XIRR',
      'EPM',
      'S&P 500',
      'VWCE',
    ])
  })

  it('should press the lines the chart shows', () => {
    expect(pressedLabels(createWrapper())).toEqual(['Earned'])
  })

  it('should switch a line on', async () => {
    const wrapper = createWrapper()
    await tap(wrapper, 'Profit')

    expect(pressedLabels(wrapper)).toEqual(['Earned', 'Profit'])
  })

  it('should save a line that was switched off', async () => {
    await tap(createWrapper(), 'Earned')
    await flushPromises()

    expect(preferencesService.saveSetting).toHaveBeenCalledWith(SettingName.SUMMARY_HIDDEN_SERIES, [
      'totalProfit',
      'xirrAnnualReturn',
      'earningsPerMonth',
      'earned',
    ])
  })

  it('should press no line while the chart compares', () => {
    expect(pressedLabels(createWrapper(true))).toEqual([])
  })

  it('should switch only the lines off while the chart compares', () => {
    expect(labels(createWrapper(true), ':disabled')).toEqual(['Earned', 'Profit', 'XIRR', 'EPM'])
  })

  it.each([
    ['compare with a second benchmark', 'vwce', 'S&P 500', ['Earned', 'S&P 500', 'VWCE']],
    ['stop comparing with one of two benchmarks', 'sp500,vwce', 'VWCE', ['Earned', 'S&P 500']],
  ])('should %s', async (_, stored, label, chips) => {
    localStorage.setItem(STORAGE_KEYS.SUMMARY_CHART_MODE, stored)
    const wrapper = createWrapper()
    await tap(wrapper, label)

    expect(pressedLabels(wrapper)).toEqual(chips)
  })

  it.each(['pointerenter', 'focusin'])(
    'should ask for the benchmarks on a %s of their group alone',
    async event => {
      const wrapper = createWrapper()
      const [lines, benchmarks] = wrapper.findAll('[role="group"]')
      await lines.trigger(event)
      await benchmarks.trigger(event)

      expect(wrapper.emitted('near')).toHaveLength(1)
    }
  )

  it('should paint each swatch but the earned one in the colour the dark scheme gives it', () => {
    useTheme().theme.value = 'dark'

    const swatches = createWrapper()
      .findAll('button > span')
      .map(swatch => swatch.attributes('style') ?? swatch.classes('bg-gain-step-2'))

    expect(swatches).toEqual([true, ...Array(5).fill(`background-color: ${DARK_SWATCH};`)])
  })
})
