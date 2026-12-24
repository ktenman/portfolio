import { describe, it, expect, afterEach } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { createMissingWeekProfit, createWeeklyProfit } from '../../tests/fixtures'
import { cellNamed, pressKey, selections } from '../../tests/test-utils'
import type { PeriodProfit } from '../../services/period-profit'
import { periodYears } from '../../services/period-profit-years'
import WeeklyProfitGrid from './weekly-profit-grid.vue'

enableAutoUnmount(afterEach)

const mountGrid = (model: PeriodProfit = createWeeklyProfit(), selected = '2025-W52') =>
  mount(WeeklyProfitGrid, {
    props: { model, years: periodYears(model), selected, previewed: null },
    attachTo: document.body,
  })

type Wrapper = ReturnType<typeof mountGrid>

const backgroundOf = (wrapper: Wrapper, name: string) =>
  cellNamed(wrapper, name)
    .classes()
    .filter(name => name.startsWith('bg-'))

describe('WeeklyProfitGrid', () => {
  it('renders one row per ISO year, newest first, with a tile per month and the year total', () => {
    const wrapper = mountGrid()

    expect([
      wrapper.findAll('.year-label').map(label => label.text()),
      wrapper.findAll('.year-total').map(total => total.text()),
      wrapper.findAll('.column-label').map(label => label.text()),
      wrapper.findAll('.month-weeks').map(tile => tile.findAll('.week-cell').length),
    ]).toEqual([
      ['2026', '2025'],
      ['—', '37.6%'],
      ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Year'],
      [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 5, 4, 4, 5, 4, 4],
    ])
  })

  it('stacks each week at its place in a tile sized to its month', () => {
    const tiles = mountGrid().findAll('.month-weeks')

    expect(
      [tiles[0], tiles[17]].map(tile => [
        tile.attributes('style'),
        tile.find('.week-cell').attributes('style'),
      ])
    ).toEqual([
      [
        'grid-row: 2; grid-column: 2; grid-template-rows: repeat(5, minmax(0, 1fr));',
        'grid-row: 1;',
      ],
      [
        'grid-row: 3; grid-column: 7; grid-template-rows: repeat(4, minmax(0, 1fr));',
        'grid-row: 4;',
      ],
    ])
  })

  it('paints each week in its step', () => {
    const wrapper = mountGrid()

    expect(
      ['Week 26 ·', 'Week 33 ·', 'Week 38 ·', 'Week 36 ·'].map(name => backgroundOf(wrapper, name))
    ).toEqual([['bg-gain-step-1'], ['bg-gain'], ['bg-change-flat'], ['bg-loss-step-2']])
  })

  it('draws a missing week as a named dashed slot that cannot be selected', async () => {
    const wrapper = mountGrid(createMissingWeekProfit(), '2026-W10')
    const missing = wrapper.find('[aria-label="Week 10 · 3 Mar – 9 Mar 2025, no daily summary"]')

    await missing.trigger('click')

    expect([missing.classes('border-dashed'), selections(wrapper)]).toEqual([true, undefined])
  })

  it('moves one week with Left and Right across a year boundary', async () => {
    const wrapper = mountGrid(createWeeklyProfit(), '2026-W01')

    pressKey(wrapper, { key: 'ArrowLeft' })
    await wrapper.setProps({ selected: '2025-W52' })
    pressKey(wrapper, { key: 'ArrowRight' })

    expect(selections(wrapper)).toEqual(['2025-W52', '2026-W01'])
  })

  it('moves a year with Up and Down and skips a missing week', async () => {
    const wrapper = mountGrid(createMissingWeekProfit(), '2026-W10')

    pressKey(wrapper, { key: 'ArrowDown' })
    await wrapper.setProps({ selected: '2024-W10' })
    pressKey(wrapper, { key: 'ArrowUp' })

    expect(selections(wrapper)).toEqual(['2024-W10', '2026-W10'])
  })

  it('stays put at the ends', () => {
    const first = mountGrid(createWeeklyProfit(), '2025-W26')
    pressKey(first, { key: 'ArrowLeft' })
    const middle = mountGrid(createWeeklyProfit(), '2025-W30')

    pressKey(middle, { key: 'ArrowUp' })
    pressKey(middle, { key: 'ArrowDown' })

    expect([selections(first), selections(middle)]).toEqual([undefined, undefined])
  })
})
