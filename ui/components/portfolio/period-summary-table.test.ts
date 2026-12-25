import { describe, it, expect, afterEach, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import type { PortfolioSummaryDto } from '../../models/generated/domain-models'
import type { PeriodProfit } from '../../services/period-profit'
import {
  createCalendarRow as row,
  createMissingWeekProfit,
  createMonthlyProfit,
  createWeeklyProfit,
  createYearlyProfit,
} from '../../tests/fixtures'
import { onNarrowScreen } from '../../tests/test-utils'
import SkeletonLoader from '../shared/skeleton-loader.vue'
import PeriodSummaryTable from './period-summary-table.vue'

enableAutoUnmount(afterEach)
afterEach(() => vi.unstubAllGlobals())

const february = (rows: PortfolioSummaryDto[]) => createMonthlyProfit(rows, '2030-01-01')

const mountTable = (model: PeriodProfit | undefined) =>
  mount(PeriodSummaryTable, { props: { model } })

type Wrapper = ReturnType<typeof mountTable>

const cellsOf = (wrapper: Wrapper, label: string) =>
  wrapper.findAll(`tbody td[data-label="${label}"]`)

const firstChange = (wrapper: Wrapper) =>
  cellsOf(wrapper, 'Month Change')[0]
    .findAll('span')
    .map(span => [span.text(), span.classes().filter(name => /^text-(gain|loss)$/.test(name))])

const monthOrder = (wrapper: Wrapper) =>
  cellsOf(wrapper, 'Month').map(cell => cell.find('.period-label').text())

const header = (wrapper: Wrapper, label: string) =>
  wrapper.findAll('thead th').find(th => th.text().startsWith(label))!

const observeEnd = () => {
  const end = { reach: () => {} }
  vi.stubGlobal(
    'IntersectionObserver',
    vi.fn(function (notify: (entries: { isIntersecting: boolean }[]) => void) {
      return {
        observe: () => {
          end.reach = () => notify([{ isIntersecting: true }])
        },
        disconnect: vi.fn(),
      }
    })
  )
  return end
}

describe('PeriodSummaryTable', () => {
  it('lists one row per month, newest first', () => {
    const wrapper = mountTable(createMonthlyProfit())

    expect([
      monthOrder(wrapper),
      cellsOf(wrapper, 'Month')[6].find('.period-coverage').text(),
    ]).toEqual([
      ['Dec 2025', 'Nov 2025', 'Oct 2025', 'Sep 2025', 'Aug 2025', 'Jul 2025', 'Jun 2025'],
      'from 27 Jun',
    ])
  })

  it('renames the date and change columns', () =>
    expect(
      mountTable(createMonthlyProfit())
        .findAll('thead th')
        .map(th => th.text().replace(/[▲▼]/g, '').trim())
    ).toEqual([
      'Month',
      'XIRR Annual Return',
      'Earnings Per Day',
      'Earnings Per Month',
      'Unrealized Profit',
      'Total Profit',
      'Month Change',
      'Total Value',
    ]))

  it('shows the closing snapshot unchanged', () => {
    const wrapper = mountTable(createMonthlyProfit())

    expect([
      cellsOf(wrapper, 'Total Value')[0].text(),
      cellsOf(wrapper, 'XIRR Annual Return')[0].text(),
    ]).toEqual(['€178,204.06', '21.18%'])
  })

  it('colours the month change and percentage separately', () => {
    const opposite = february([
      row('2025-01-31', 0, 1000),
      row('2025-02-01', -40, 960),
      row('2025-02-02', 60, 10100),
    ])

    expect([
      firstChange(mountTable(createMonthlyProfit())),
      firstChange(mountTable(opposite)),
    ]).toEqual([
      [
        ['€9,110.23', ['text-gain']],
        ['(5.4%)', ['text-gain']],
      ],
      [
        ['€60.00', ['text-gain']],
        ['(−3.0%)', ['text-loss']],
      ],
    ])
  })

  it('keeps a zero euro change beside a non-zero percentage', () => {
    const netZero = february([
      row('2025-01-31', 0, 1000),
      row('2025-02-01', 100, 1100),
      row('2025-02-02', 0, 10000),
    ])

    expect(firstChange(mountTable(netZero))).toEqual([
      ['€0.00', []],
      ['(8.9%)', ['text-gain']],
    ])
  })

  it('prints a tiny loss as an uncoloured 0.0%', () => {
    const tiny = february([row('2025-01-31', 0), row('2025-02-28', -40, 99960)])

    expect(firstChange(mountTable(tiny))[1]).toEqual(['(0.0%)', []])
  })

  it('shows a dash for an unavailable percentage', () => {
    const unavailable = february([row('2025-01-31', 0, 0), row('2025-02-01', 100, 100)])

    expect(firstChange(mountTable(unavailable))).toEqual([
      ['€100.00', ['text-gain']],
      ['(—)', []],
      ['percentage unavailable', []],
    ])
  })

  it('sorts months by key and month change by number', async () => {
    const wrapper = mountTable(createMonthlyProfit())

    await header(wrapper, 'Month').trigger('click')
    const byMonth = monthOrder(wrapper)[0]
    await header(wrapper, 'Month Change').trigger('click')

    expect([byMonth, monthOrder(wrapper)]).toEqual([
      'Jun 2025',
      ['Jun 2025', 'Jul 2025', 'Oct 2025', 'Sep 2025', 'Dec 2025', 'Aug 2025', 'Nov 2025'],
    ])
  })

  it('shows a loading table until the months arrive', () => {
    const wrapper = mountTable(undefined)

    expect([
      wrapper.findComponent(SkeletonLoader).exists(),
      wrapper.find('tbody').exists(),
    ]).toEqual([true, false])
  })

  it('keeps the six mobile card fields', () => {
    onNarrowScreen()

    expect(
      mountTable(createMonthlyProfit())
        .find('.mobile-card')
        .findAll('.label')
        .map(label => label.text())
    ).toEqual([
      'Month',
      'XIRR Annual Return',
      'Earnings Per Month',
      'Total Profit',
      'Month Change',
      'Total Value',
    ])
  })

  it('lists years under Year and Year Change', () => {
    const wrapper = mountTable(createYearlyProfit())

    expect([
      cellsOf(wrapper, 'Year').map(cell => cell.find('.period-label').text()),
      cellsOf(wrapper, 'Year Change').length,
    ]).toEqual([['2026', '2025', '2024', '2023'], 4])
  })

  it('lists weeks under Week and Week Change', () => {
    const wrapper = mountTable(createWeeklyProfit())
    const first = cellsOf(wrapper, 'Week')[0]

    expect([
      wrapper.findAll('thead th').map(th => th.text().replace(/[▲▼]/g, '').trim()),
      cellsOf(wrapper, 'Week').length,
      ['.period-label', '.period-coverage', '.period-note'].map(name => first.find(name).text()),
    ]).toEqual([
      [
        'Week',
        'XIRR Annual Return',
        'Earnings Per Day',
        'Earnings Per Month',
        'Unrealized Profit',
        'Total Profit',
        'Week Change',
        'Total Value',
      ],
      28,
      ['W01 2026', 'to 31 Dec 2025', 'No daily summary for 30 Dec'],
    ])
  })

  it('shows the newest 30 weeks until the end of the table comes into view', () =>
    expect(cellsOf(mountTable(createMissingWeekProfit()), 'Week').length).toBe(30))

  it('shows 30 more weeks each time the end of the table comes into view', async () => {
    const end = observeEnd()
    const wrapper = mountTable(createMissingWeekProfit())
    await nextTick()

    end.reach()
    await nextTick()

    expect(cellsOf(wrapper, 'Week').length).toBe(60)
  })

  it('starts again from the newest 30 weeks after showing months', async () => {
    const end = observeEnd()
    const wrapper = mountTable(createMissingWeekProfit())
    await nextTick()
    end.reach()
    await nextTick()

    await wrapper.setProps({ model: createMonthlyProfit() })
    await wrapper.setProps({ model: createMissingWeekProfit() })

    expect(cellsOf(wrapper, 'Week').length).toBe(30)
  })

  it('keeps the weeks it shows when the weeks refresh', async () => {
    const end = observeEnd()
    const wrapper = mountTable(createMissingWeekProfit())
    await nextTick()
    end.reach()
    await nextTick()

    await wrapper.setProps({ model: createMissingWeekProfit() })

    expect(cellsOf(wrapper, 'Week').length).toBe(60)
  })
})
