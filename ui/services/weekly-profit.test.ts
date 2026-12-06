import { describe, expect, it } from 'vitest'
import {
  createCalendarRow as row,
  createMissingWeekProfit,
  createWeeklyProfit,
} from '../tests/fixtures'
import { formatCurrencyChange } from '../utils/formatters'
import { addDays } from '../utils/iso-dates'
import { formatPeriodChange, periodOn, samePeriodIn } from './period-profit'
import { periodYears } from './period-profit-years'
import { buildWeeklyProfit, weeksByMonth } from './weekly-profit'

const sundays = (from: string, count: number) =>
  Array.from({ length: count }, (_, i) => addDays(from, 7 * i))

describe('weekly profit of the visual fixture', () => {
  const model = createWeeklyProfit()
  it('builds 28 weeks from 2025-W26 to 2026-W01 spanning Jun – Dec 2025', () =>
    expect([
      model.periods.length,
      model.periods[0].key,
      model.periods.slice(-1)[0].key,
      model.span,
    ]).toEqual([28, '2025-W26', '2026-W01', 'Jun – Dec 2025']))
  it('labels the first and last weeks with coverage, change, percent and note', () =>
    expect(
      [model.periods[0], model.periods.slice(-1)[0]].map(w => [
        w.label,
        w.title,
        w.coverage,
        formatCurrencyChange(w.change),
        formatPeriodChange(w.percent),
        w.note,
      ])
    ).toEqual([
      ['W26 2025', 'Week 26 · 23 Jun – 29 Jun 2025', 'from 27 Jun', '+€388.36', '+0.4%', ''],
      [
        'W01 2026',
        'Week 1 · 29 Dec 2025 – 4 Jan 2026',
        'to 31 Dec 2025',
        '+€1,601.81',
        '+0.9%',
        'No daily summary for 30 Dec',
      ],
    ]))
  it('counts 24 up, 3 down and 1 flat weeks averaging +€1,583.71', () =>
    expect([model.up, model.down, model.flat, model.average, model.excluded]).toEqual([
      24,
      3,
      1,
      1583.71,
      '',
    ]))
  it('offers W52 2025 as best and W36 2025 as worst', () =>
    expect([model.best?.key, model.worst?.key]).toEqual(['2025-W52', '2025-W36']))
  it('colours weeks by the 0.2, 0.6, 1.5 and 3 percent steps', () =>
    expect(
      ['2025-W26', '2025-W32', '2025-W27', '2025-W33', '2025-W38', '2025-W42', '2025-W36'].map(
        key => periodOn(model, key)!.step
      )
    ).toEqual(['gain-1', 'gain-2', 'gain-3', 'gain-4', 'flat', 'loss-1', 'loss-2']))
  it('ranks a week among the closed weeks of its ISO year', () =>
    expect(['2025-W52', '2025-W35', '2026-W01'].map(key => periodOn(model, key)!.name)).toEqual([
      'Week 52 · 22 Dec – 28 Dec 2025, +€5,516.06, +3.2%, Best of 27 weeks in 2025, ranked by euro profit',
      'Week 35 · 25 Aug – 31 Aug 2025, +€2,014.09, +1.6%, 11th best of 27 weeks in 2025, ranked by euro profit',
      'Week 1 · 29 Dec 2025 – 4 Jan 2026, to 31 Dec 2025, +€1,601.81, +0.9%, Best of 1 week in 2026, ranked by euro profit',
    ]))
  it('totals each calendar year as Monthly does', () =>
    expect(periodYears(model).map(y => [y.year, y.text, y.name])).toEqual([
      ['2026', '—', '2026, no daily summary yet'],
      ['2025', '37.6%', '2025, from 27 Jun, +€44,343.78, +37.6%'],
    ]))
  it('gives 2025 its 52 weeks and leaves the weeks before the history blank', () => {
    const { slots } = periodYears(model)[1]
    expect([slots.length, slots[24], slots[25]?.key]).toEqual([52, null, '2025-W26'])
  })
})

it('leaves an open week of only Monday unranked but counts it', () => {
  const model = buildWeeklyProfit(
    [row('2026-11-22', 0), row('2026-11-29', 300), row('2026-11-30', 800)],
    '2026-11-30'
  )!
  expect([model.periods.map(w => w.name), model.up]).toEqual([
    [
      'Week 48 · 23 Nov – 29 Nov 2026, +€300.00, +0.3%, Best of 1 week in 2026, ranked by euro profit',
      'Week 49 · 30 Nov – 6 Dec 2026, so far, +€500.00, +0.5%',
    ],
    2,
  ])
})

it('puts 29 to 31 December 2025 into 2026-W01 and 1 to 3 January 2027 into 2026-W53', () => {
  const model = buildWeeklyProfit(
    [row('2025-12-28', 0), row('2025-12-31', 100), row('2026-12-27', 200), row('2027-01-03', 300)],
    '2027-01-10'
  )!
  const months = weeksByMonth(periodYears(model)[0])
  expect([model.periods.map(w => w.key), months[0][0]?.key, months[11].slice(-1)[0]?.key]).toEqual([
    ['2026-W01', '2026-W52', '2026-W53'],
    '2026-W01',
    '2026-W53',
  ])
})

it('gives each month the weeks whose Thursday it holds', () => {
  const model = buildWeeklyProfit(
    sundays('2024-12-29', 158).map((date, i) => row(date, i)),
    '2028-01-02'
  )!
  expect(periodYears(model).map(year => weeksByMonth(year).map(weeks => weeks.length))).toEqual([
    [4, 4, 4, 5, 4, 4, 5, 4, 5, 4, 4, 5],
    [5, 4, 4, 5, 4, 4, 5, 4, 4, 5, 4, 5],
    [5, 4, 4, 4, 5, 4, 5, 4, 4, 5, 4, 4],
  ])
})

it('withholds a year total that reaches back across New Year', () => {
  const model = buildWeeklyProfit(
    [row('2025-12-14', 0), row('2025-12-20', 100), row('2026-01-10', 200)],
    '2026-01-31'
  )!
  expect(periodYears(model).map(y => [y.year, y.text, y.note])).toEqual([
    ['2026', '—', 'Year result unavailable: missing year-end summary'],
    ['2025', '0.1%', ''],
  ])
})

it('withholds a year total without its 31 December summary', () => {
  const model = buildWeeklyProfit([row('2024-12-29', 0), row('2025-01-05', 100)], '2025-01-31')!
  expect(periodYears(model).map(y => [y.year, y.text, y.note])).toEqual([
    ['2025', '—', 'Year result unavailable: missing year-end summary'],
  ])
})

it('names an open year by the day it reaches', () => {
  const model = buildWeeklyProfit([row('2025-12-31', 0), row('2026-01-07', 100)], '2026-01-07')!
  expect(periodYears(model).map(y => [y.year, y.text, y.name])).toEqual([
    ['2026', '0.1%', '2026, to 7 Jan, +€100.00, +0.1%'],
  ])
})

it('keeps the closed year in its row while the open week belongs to it', () => {
  const model = buildWeeklyProfit(
    [row('2026-12-30', 0), row('2026-12-31', 1000), row('2027-01-02', 3000)],
    '2027-01-02'
  )!
  expect(periodYears(model).map(y => [y.year, y.text, y.name])).toEqual([
    ['2026', '1.0%', '2026, from 30 Dec, +€1,000.00, +1.0%'],
  ])
})

describe('the same week in another year', () => {
  const model = createMissingWeekProfit()
  it('names a missing week by its dates', () =>
    expect(periodYears(model)[1].slots[9]?.name).toBe(
      'Week 10 · 3 Mar – 9 Mar 2025, no daily summary'
    ))
  it('skips a missing week in the same direction', () =>
    expect([samePeriodIn(model, '2026-W10', -1), samePeriodIn(model, '2024-W10', 1)]).toEqual([
      '2024-W10',
      '2026-W10',
    ]))
  it('stops at either end of the history', () =>
    expect([samePeriodIn(model, '2024-W10', -1), samePeriodIn(model, '2025-W20', 1)]).toEqual([
      null,
      null,
    ]))
  it('falls back from week 53 to week 52', () =>
    expect(
      samePeriodIn(
        buildWeeklyProfit(
          sundays('2020-12-20', 60).map((date, i) => row(date, i)),
          '2022-02-06'
        )!,
        '2020-W53',
        1
      )
    ).toBe('2021-W52'))
})
