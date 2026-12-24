import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import {
  createCalendarRow as row,
  createMissingMonthRows,
  createMissingWeekProfit,
  createMonthlyProfit,
  createWeeklyProfit,
  createYearlyProfit,
} from '../../tests/fixtures'
import type { PeriodProfit } from '../../services/period-profit'
import { periodYears } from '../../services/period-profit-years'
import DailyProfitCell from './daily-profit-cell.vue'
import PeriodProfitCompact from './period-profit-compact.vue'

const mountCompact = (model: PeriodProfit = createMonthlyProfit(), heading = 'Monthly profit') =>
  mount(PeriodProfitCompact, { props: { model, years: periodYears(model), heading } })

const mountWeekly = (model: PeriodProfit) => mountCompact(model, 'Weekly profit')

const variantsOf = (wrapper: ReturnType<typeof mountCompact>) =>
  wrapper.findAllComponents(DailyProfitCell).map(cell => cell.props('variant'))

describe('PeriodProfitCompact', () => {
  it('summarises the years and figures', () => {
    const wrapper = mountCompact()

    expect([
      wrapper.find('h2').text(),
      wrapper.find('.compact-counts').text(),
      wrapper.find('.compact-span').text(),
      wrapper.find('.dot-total').text(),
      wrapper.find('.sr-only').text(),
    ]).toEqual([
      'Monthly profit',
      '7 up · 0 down',
      'Jun – Dec 2025',
      '37.6%',
      '2025, from 27 Jun, +€44,343.78, +37.6%',
    ])
  })

  it('leaves the coverage of a partial year to the dots', () =>
    expect(
      mountCompact(
        createMonthlyProfit([
          row('2024-11-30', 0),
          row('2024-12-31', 10),
          row('2025-01-31', 20),
          row('2025-02-14', 30),
        ])
      )
        .find('.year-notes')
        .exists()
    ).toBe(false))

  it('notes an unavailable year result under the dots without repeating it to screen readers', () => {
    const wrapper = mountCompact(
      createMonthlyProfit([
        row('2024-12-31', 0, 0),
        row('2025-01-31', 200, 150),
        row('2025-02-28', 300, 300),
      ])
    )

    expect([
      wrapper.findAll('.year-notes p').map(note => note.text()),
      wrapper.find('.year-notes').attributes('aria-hidden'),
    ]).toEqual([['2025 · Percentage unavailable'], 'true'])
  })

  it('tells screen readers the best month is ranked by euro profit', () =>
    expect(mountCompact().find('.compact-extreme .compact-label').text()).toBe(
      'Best month by euro profit · Nov 2025'
    ))

  it('paints a dot per month in its step and keeps empty slots in their columns', () => {
    const wrapper = mountCompact()

    expect([variantsOf(wrapper), wrapper.find('.dot-grid').element.children.length]).toEqual([
      ['gain-1', 'gain-3', 'gain-4', 'gain-3', 'gain-3', 'gain-4', 'gain-4'],
      28,
    ])
  })

  it('draws a missing month as a dashed dot', () =>
    expect(
      variantsOf(mountCompact(createMonthlyProfit(createMissingMonthRows(), '2030-01-01')))
    ).toEqual(['flat', 'missing', 'flat']))

  it('hides the dots from assistive technology and ignores taps', () => {
    const wrapper = mountCompact()
    const dots = wrapper.findAllComponents(DailyProfitCell)

    expect([
      wrapper.find('.dot-grid').attributes('aria-hidden'),
      dots.some(dot => dot.attributes('tabindex') !== undefined),
      dots.some(dot => dot.attributes('role') === 'button'),
    ]).toEqual(['true', false, false])
  })

  it('summarises weeks in weekly words', () => {
    const wrapper = mountCompact(createWeeklyProfit(), 'Weekly profit')

    expect([
      wrapper.find('h2').text(),
      wrapper.find('.compact-counts').text(),
      wrapper.find('.compact-span').text(),
      wrapper.findAll('.compact-row .compact-label').map(label => label.text()),
      wrapper.findAll('.compact-value')[1].text(),
    ]).toEqual([
      'Weekly profit',
      '24 up · 3 down',
      'Jun – Dec 2025',
      [
        'Flat weeks',
        'Average week',
        'Best week by euro profit · W52 2025',
        'Worst week by euro profit · W36 2025',
      ],
      '+€1,583.71',
    ])
  })

  it('splits each month into its weeks as bands', () => {
    const wrapper = mountWeekly(createWeeklyProfit())

    expect([
      wrapper.findAll('.week-bands').length,
      wrapper.findAll('.week-band').length,
      wrapper.findAll('.week-band.bg-change-flat').length,
      wrapper.findAll('.missing').length,
      wrapper.find('.dot-grid').element.children.length,
    ]).toEqual([8, 35, 1, 0, 3 * 14])
  })

  it('draws a missing week as a dashed band', () =>
    expect(mountWeekly(createMissingWeekProfit()).findAll('.week-band.missing').length).toBe(1))

  it('draws a bar per year instead of dots', () => {
    const wrapper = mountCompact(createYearlyProfit(), 'Yearly profit')

    expect([
      wrapper.findAll('.year-grid.compact .year-bar').length,
      wrapper.find('.dot-grid').exists(),
      wrapper.find('.compact-head > .sr-only').text(),
    ]).toEqual([4, false, '2026, to 24 Dec, +€500.00, +0.5%'])
  })
})
