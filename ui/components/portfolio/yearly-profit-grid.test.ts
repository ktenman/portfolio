import { describe, it, expect, afterEach } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { createCalendarRow as row, createYearlyProfit } from '../../tests/fixtures'
import { cellNamed, gridOf, pressKey, selections } from '../../tests/test-utils'
import { periodYears } from '../../services/period-profit-years'
import YearlyProfitGrid from './yearly-profit-grid.vue'

enableAutoUnmount(afterEach)

const yearEnds = (profits: Record<number, number>) =>
  createYearlyProfit(
    Object.entries(profits).map(([year, profit]) => row(`${year}-12-31`, profit)),
    '2030-01-01'
  )

const mountGrid = (model = createYearlyProfit(), selected = '2026', compact = false) =>
  mount(YearlyProfitGrid, {
    props: { model, years: periodYears(model), selected, previewed: null, compact },
    attachTo: document.body,
  })

const textsOf = (wrapper: ReturnType<typeof mountGrid>) =>
  wrapper.findAll('.year-row').map(year => year.text())

const barStyles = (wrapper: ReturnType<typeof mountGrid>) =>
  wrapper.findAll('.year-bar').map(bar => bar.attributes('style'))

describe('YearlyProfitGrid', () => {
  it('lists the newest year first with its euros and percent', () => {
    expect(textsOf(mountGrid())).toEqual([
      '2026+€500.00+0.5%',
      '2025+€12,000.00+12.0%',
      '2024−€3,000.00−2.9%',
      '2023+€8,000.00+8.0%',
    ])
  })

  it.each([
    [
      'gains right and losses left of one zero line',
      { 2021: 0, 2022: -2000, 2023: 6000, 2024: 10000 },
      ['left: 20%;', 'left: 20%; width: 40%;', 'left: 20%; width: 80%;', 'right: 80%; width: 20%;'],
    ],
    [
      'gains alone from the left edge',
      { 2022: 0, 2023: 500, 2024: 3000 },
      ['left: 0%;', 'left: 0%; width: 100%;', 'left: 0%; width: 20%;'],
    ],
    [
      'losses alone from the right edge',
      { 2022: 0, 2023: -500, 2024: -2500 },
      ['left: 100%;', 'right: 0%; width: 100%;', 'right: 0%; width: 25%;'],
    ],
    [
      'unchanged years as nothing at the zero line',
      { 2022: 40, 2023: 40, 2024: 40 },
      ['left: 0%;', 'left: 0%; width: 0%;', 'left: 0%; width: 0%;'],
    ],
    [
      'a result of two years on the same scale',
      { 2021: 0, 2022: 100, 2024: 300 },
      ['left: 0%;', 'left: 0%; width: 100%;', 'left: 0%;', 'left: 0%; width: 50%;'],
    ],
  ])('draws %s', (_, profits, styles) => {
    const wrapper = mountGrid(yearEnds(profits), '2024')

    expect([wrapper.find('.zero-line').attributes('style'), ...barStyles(wrapper)]).toEqual(styles)
  })

  it('paints each bar with its percent step', () => {
    const fills = mountGrid()
      .findAll('.year-bar')
      .map(bar => bar.classes().find(name => name.startsWith('bg-')))

    expect(fills).toEqual(['bg-change-flat', 'bg-gain-step-3', 'bg-loss-step-1', 'bg-gain-step-2'])
  })

  it('shows a year without a daily summary as a dash that cannot be selected', async () => {
    const wrapper = mountGrid(yearEnds({ 2021: 0, 2022: 100, 2024: 300 }), '2024')

    await cellNamed(wrapper, '2023, no daily summary').trigger('click')

    expect([textsOf(wrapper)[1], selections(wrapper)]).toEqual(['2023—', undefined])
  })

  it('moves to the newer year with Up and Right and to the older one with Down and Left', () => {
    const wrapper = mountGrid(createYearlyProfit(), '2024')

    pressKey(wrapper, { key: 'ArrowUp' })
    pressKey(wrapper, { key: 'ArrowRight' })
    pressKey(wrapper, { key: 'ArrowDown' })
    pressKey(wrapper, { key: 'ArrowLeft' })

    expect(selections(wrapper)).toEqual(['2025', '2025', '2023', '2023'])
  })

  it('rounds the euros and takes no input on a phone', () => {
    const wrapper = mountGrid(
      createYearlyProfit([row('2025-12-31', 0), row('2026-12-24', 21734.9)]),
      '',
      true
    )

    expect([textsOf(wrapper), gridOf(wrapper).attributes('inert')]).toEqual([
      ['2026+€21,735+21.7%'],
      '',
    ])
  })
})
