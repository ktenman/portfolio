import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import type { PortfolioSummaryDto } from '../../models/generated/domain-models'
import {
  createCalendarRow as row,
  createMonthlyProfit,
  createWeeklyProfit,
} from '../../tests/fixtures'
import { periodOn, type ObservedPeriod, type PeriodUnit } from '../../services/period-profit'
import PeriodProfitPanel from './period-profit-panel.vue'

const fixtureMonth = (key: string) => periodOn(createMonthlyProfit(), key)!

const february = (rows: PortfolioSummaryDto[]) =>
  periodOn(createMonthlyProfit(rows, '2030-01-01'), '2025-02')!

const mountPanel = (
  period: ObservedPeriod,
  previous: string | null = null,
  next: string | null = null,
  name: PeriodUnit['name'] = 'month'
) => mount(PeriodProfitPanel, { props: { period, name, previous, next } })

type Wrapper = ReturnType<typeof mountPanel>

const textsOf = (wrapper: Wrapper, selectors: string[]) =>
  selectors.map(selector => wrapper.find(selector).text().replace(/\s+/g, ' '))

const arrow = (wrapper: Wrapper, label: string) => wrapper.find(`button[aria-label="${label}"]`)

describe('PeriodProfitPanel', () => {
  it("shows December's figures", () => {
    const wrapper = mountPanel(fixtureMonth('2025-12'), '2025-11')

    expect(
      textsOf(wrapper, [
        '.period-label',
        '.period-amount',
        '.period-percent',
        '.period-detail',
        '.period-note',
      ])
    ).toEqual([
      'December 2025',
      '+€9,110.23',
      '+5.4%',
      '3rd best of 7 months · closed at €178,204.06 · XIRR 21.18%',
      'No daily summary for 30 Dec',
    ])
  })

  it('adds the coverage to the label', () =>
    expect(textsOf(mountPanel(fixtureMonth('2025-06')), ['.period-label'])).toEqual([
      'June 2025 · from 27 Jun',
    ]))

  it('colours the amount and the percentage independently', () => {
    const wrapper = mountPanel(
      february([
        row('2025-01-31', 0, 1000),
        row('2025-02-01', -40, 960),
        row('2025-02-02', 60, 10100),
      ])
    )

    expect([
      wrapper.find('.period-amount').classes('text-gain'),
      wrapper.find('.period-percent').classes('text-loss'),
    ]).toEqual([true, true])
  })

  it('shows a dash and the note when the percentage is unavailable', () => {
    const wrapper = mountPanel(february([row('2025-01-31', 0, 0), row('2025-02-01', 100, 100)]))

    expect([
      ...textsOf(wrapper, ['.period-percent', '.period-note']),
      wrapper.find('.period-percent').classes(),
    ]).toEqual(['—', 'Percentage unavailable', ['period-percent']])
  })

  it('disables the previous arrow at the first month and emits neighbours', async () => {
    const wrapper = mountPanel(fixtureMonth('2025-06'), null, '2025-07')

    await arrow(wrapper, 'Previous month').trigger('click')
    await arrow(wrapper, 'Next month').trigger('click')

    expect([
      arrow(wrapper, 'Previous month').attributes('aria-disabled'),
      wrapper.emitted('select'),
    ]).toEqual(['true', [['2025-07']]])
  })

  it("shows a week's label and names its arrows after weeks", () => {
    const wrapper = mountPanel(periodOn(createWeeklyProfit(), '2025-W52')!, null, null, 'week')

    expect([
      ...textsOf(wrapper, ['.period-label']),
      wrapper.find('.period-detail').text().includes('Best of 27 weeks in 2025'),
      wrapper.findAll('button').map(button => button.attributes('aria-label')),
    ]).toEqual(['Week 52 · 22 Dec – 28 Dec 2025', true, ['Previous week', 'Next week']])
  })
})
