import { describe, it, expect, afterEach } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { createPortfolioSummaryDto } from '../../tests/fixtures'
import DailySummaryTable from './daily-summary-table.vue'

enableAutoUnmount(afterEach)

describe('DailySummaryTable', () => {
  it('renders the columns and 24h change as the page did', () => {
    const wrapper = mount(DailySummaryTable, {
      props: {
        summaries: [
          createPortfolioSummaryDto({
            date: '2025-12-02',
            totalValue: 100000,
            totalProfitChange24h: 250.5,
            totalProfitChange24hPercent: 0.25,
          }),
          createPortfolioSummaryDto({
            date: '2025-12-01',
            totalValue: 100000,
            totalProfitChange24h: 0.005,
          }),
        ],
      },
    })
    const changes = wrapper.findAll('tbody td[data-label="24h Change"]')

    expect([
      wrapper.findAll('thead th').map(th => th.text().replace(/[▲▼]/g, '').trim()),
      changes[0].find('.text-gain').text().split(/\s+/),
      changes[1].text(),
    ]).toEqual([
      [
        'Date',
        'XIRR Annual Return',
        'Earnings Per Day',
        'Earnings Per Month',
        'Unrealized Profit',
        'Total Profit',
        '24h Change',
        'Total Value',
      ],
      ['€250.50', '(0.25%)'],
      '',
    ])
  })

  it('shows the day percentage the backend serves', () => {
    const wrapper = mount(DailySummaryTable, {
      props: {
        summaries: [
          createPortfolioSummaryDto({
            totalValue: 20,
            totalProfitChange24h: 10,
            totalProfitChange24hPercent: 1,
          }),
        ],
      },
    })

    expect(
      wrapper.find('tbody td[data-label="24h Change"] .text-gain').text().split(/\s+/)
    ).toEqual(['€10.00', '(1.00%)'])
  })

  it('shows no percentage when the backend leaves it out', () => {
    const wrapper = mount(DailySummaryTable, {
      props: {
        summaries: [
          createPortfolioSummaryDto({
            totalProfitChange24h: 10,
            totalProfitChange24hPercent: undefined,
          }),
        ],
      },
    })

    expect(wrapper.find('tbody td[data-label="24h Change"]').text().split(/\s+/)).toEqual([
      '€10.00',
    ])
  })
})
