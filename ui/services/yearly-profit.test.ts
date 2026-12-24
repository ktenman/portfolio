import { describe, expect, it } from 'vitest'
import { createCalendarRow as row, createYearlyProfit } from '../tests/fixtures'
import { periodYears, yearNotes } from './period-profit-years'

describe('four years of history', () => {
  const model = createYearlyProfit()

  it('measures each year from the last summary before it', () =>
    expect(model.periods.map(year => [year.label, year.change, year.step])).toEqual([
      ['2023', 8000, 'gain-2'],
      ['2024', -3000, 'loss-1'],
      ['2025', 12000, 'gain-3'],
      ['2026', 500, 'flat'],
    ]))

  it('names the first and the open year by the days they cover', () =>
    expect([model.periods[0].name, model.periods[3].name]).toEqual([
      '2023, from 1 Mar, +€8,000.00, +8.0%, 2nd best of 4 years, ranked by euro profit',
      '2026, to 24 Dec, +€500.00, +0.5%, 3rd best of 4 years, ranked by euro profit',
    ]))

  it('spans the first to the last year', () => expect(model.span).toBe('2023 – 2026'))
})

it('spans a single year by its number', () =>
  expect(createYearlyProfit([row('2026-02-01', 0), row('2026-03-01', 10)]).span).toBe('2026'))

describe('a year without a daily summary', () => {
  const model = createYearlyProfit(
    [
      row('2021-12-31', 0),
      row('2022-12-31', 1000),
      row('2024-12-31', 3000),
      row('2025-12-31', 4000),
    ],
    '2030-01-01'
  )

  it('leaves the next year its result but not its place in the counts', () => {
    const years = periodYears(model)
    expect([years[1].name, yearNotes(years), model.up, model.excluded]).toEqual([
      '2024, from 31 Dec 2022, +€2,000.00, +2.0%',
      [],
      2,
      '1 year not counted, covering more than one year',
    ])
  })
})

it.each([
  ['2024-01-01', '1 Jan – 31 Dec 2023'],
  ['2024-12-31', '1 Jan 2023 – 30 Dec 2024'],
])('dates a gap of a year or more before %s with its years', (next, gap) => {
  const [year] = createYearlyProfit([row('2022-12-31', 0), row(next, 10)]).periods
  expect(year.note).toBe(`Covers 2 years, no daily summary for ${gap}`)
})
