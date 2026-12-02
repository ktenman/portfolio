import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import {
  createCalendarRow as row,
  createMonthlyProfit,
  createWeeklyProfit,
} from '../../tests/fixtures'
import type { PeriodProfit } from '../../services/period-profit'
import DailyProfitCell from './daily-profit-cell.vue'
import PeriodProfitFigures from './period-profit-figures.vue'

const mountFigures = (model: PeriodProfit = createMonthlyProfit()) =>
  mount(PeriodProfitFigures, { props: { model } })

const normalised = (text: string) => text.replace(/\s+/g, ' ').trim()

describe('PeriodProfitFigures', () => {
  it('shows the counts, flat hint and average', () =>
    expect(
      mountFigures()
        .findAll('.figure-value')
        .map(value => normalised(value.text()))
    ).toEqual(['7', '0', '0 under ±0.3%', '+€6,334.83']))

  it('offers only the best month for an all-gain history', async () => {
    const wrapper = mountFigures()
    const buttons = wrapper.findAll('button')

    await buttons[0].trigger('click')

    expect([
      buttons.length,
      wrapper.text().includes('Worst month'),
      wrapper.emitted('select'),
    ]).toEqual([1, false, [['2025-11']]])
  })

  it('sets the amount and month of a shortcut beneath its label', () =>
    expect(
      mountFigures()
        .findAll('.extreme-label, .extreme-value > span')
        .map(span => normalised(span.text()))
    ).toEqual(['Best month by euro profit', '+€12,307.39', 'Nov 2025']))

  it('marks a shortcut without a colour swatch', () =>
    expect(mountFigures().findAllComponents(DailyProfitCell)).toEqual([]))

  it('shows a dash average and the excluded count without single months', () => {
    const wrapper = mountFigures(
      createMonthlyProfit([row('2025-01-15', 0), row('2025-03-31', 100)], '2030-01-01')
    )

    expect([
      normalised(wrapper.findAll('.figure-value')[3].text()),
      wrapper.find('.figures-excluded').text(),
      wrapper.findAll('button').length,
    ]).toEqual(['—', '1 month not counted, covering more than one month', 0])
  })

  it('counts weeks in weekly words', () => {
    const wrapper = mountFigures(createWeeklyProfit())

    expect([
      wrapper.findAll('.figure-label, .figure-value').map(figure => normalised(figure.text())),
      wrapper
        .findAll('.extreme-label, .extreme-value > span:not(.extreme-amount)')
        .map(span => normalised(span.text())),
    ]).toEqual([
      [
        'Up weeks',
        '24',
        'Down weeks',
        '3',
        'Flat weeks',
        '1 under ±0.2%',
        'Average week',
        '+€1,583.71',
      ],
      ['Best week by euro profit', 'W52 2025', 'Worst week by euro profit', 'W36 2025'],
    ])
  })
})
