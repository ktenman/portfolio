import { describe, it, expect, afterEach } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { createMonthlyProfit, createWeeklyProfit, createYearlyProfit } from '../../tests/fixtures'
import { cellNamed, gridOf, pressKey, selections } from '../../tests/test-utils'
import { periodOn } from '../../services/period-profit'
import { periodYears } from '../../services/period-profit-years'
import MonthlyProfitGrid from './monthly-profit-grid.vue'
import WeeklyProfitGrid from './weekly-profit-grid.vue'
import YearlyProfitGrid from './yearly-profit-grid.vue'

enableAutoUnmount(afterEach)

describe.each([
  ['Monthly profit calendar', MonthlyProfitGrid, createMonthlyProfit(), '2025-12', '2025-11'],
  ['Weekly profit map', WeeklyProfitGrid, createWeeklyProfit(), '2025-W52', '2025-W51'],
  ['Yearly profit chart', YearlyProfitGrid, createYearlyProfit(), '2026', '2025'],
])('%s', (label, component, model, selected, other) => {
  const mountGrid = (previewed: string | null = null) =>
    mount(component, {
      props: { model, years: periodYears(model), selected, previewed },
      attachTo: document.body,
    })

  const cellOf = (wrapper: ReturnType<typeof mountGrid>, key: string) =>
    cellNamed(wrapper, periodOn(model, key)!.name)

  it('has a name and takes focus', () => {
    const grid = gridOf(mountGrid())

    expect([grid.attributes('aria-label'), grid.attributes('tabindex')]).toEqual([label, '0'])
  })

  it('describes the selected period and marks no other as current', () => {
    const wrapper = mountGrid()
    const { name } = periodOn(model, selected)!

    expect(wrapper.findAll('[aria-current]').map(cell => cell.attributes())).toEqual([
      expect.objectContaining({
        id: gridOf(wrapper).attributes('aria-describedby'),
        role: 'img',
        'aria-label': name,
        title: name,
        'aria-current': 'true',
      }),
    ])
  })

  it('selects on click and focuses the grid', async () => {
    const wrapper = mountGrid()

    await cellOf(wrapper, other).trigger('click')

    expect([selections(wrapper), document.activeElement]).toEqual([
      [other],
      gridOf(wrapper).element,
    ])
  })

  it('previews with a mouse but not with touch', async () => {
    const wrapper = mountGrid()

    await cellOf(wrapper, other).trigger('pointerenter', { pointerType: 'mouse' })
    await cellOf(wrapper, other).trigger('pointerenter', { pointerType: 'touch' })
    await gridOf(wrapper).trigger('pointerleave')

    expect(wrapper.emitted('preview')).toEqual([[other], [null]])
  })

  it('outlines the previewed period unless it is selected', () =>
    expect([other, selected].map(key => mountGrid(key).findAll('.previewed').length)).toEqual([
      1, 0,
    ]))

  it('ignores keys with modifiers', () => {
    const wrapper = mountGrid()

    const prevented = pressKey(wrapper, { key: 'ArrowLeft', ctrlKey: true })

    expect([prevented, selections(wrapper)]).toEqual([false, undefined])
  })
})
