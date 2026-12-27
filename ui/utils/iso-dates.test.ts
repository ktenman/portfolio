import { afterAll, beforeAll, describe, it, expect, vi } from 'vitest'
import {
  addDays,
  addMonths,
  daysBetween,
  formatDayMonth,
  formatDayRange,
  formatFullDate,
  formatFullMonth,
  formatMonth,
  formatMonthSpan,
  formatWeekdayDate,
  isoWeekOf,
  lastDayOfMonth,
  mondayIndex,
  mondayOfWeek,
  monthName,
  monthsBefore,
  tallinnDay,
  weeksInYear,
} from './iso-dates'

describe('tallinnDay', () => {
  it('places an instant at half past midnight on its Tallinn day', () => {
    expect(tallinnDay('2026-11-08T22:30:00Z')).toBe('2026-11-09')
  })
})

describe('addDays', () => {
  it.each([
    ['2025-12-31', 1, '2026-01-01'],
    ['2025-03-01', -1, '2025-02-28'],
    ['2024-03-01', -1, '2024-02-29'],
    ['2025-03-29', 2, '2025-03-31'],
    ['2025-10-25', 2, '2025-10-27'],
    ['2025-06-30', 0, '2025-06-30'],
  ] as const)('moves %s by %s days to %s', (date, days, expected) => {
    expect(addDays(date, days)).toBe(expected)
  })
})

describe('daysBetween', () => {
  it.each([
    ['2025-06-30', '2025-12-31', 184],
    ['2025-12-29', '2025-12-31', 2],
    ['2025-03-29', '2025-03-31', 2],
    ['2025-10-25', '2025-10-27', 2],
    ['2025-12-31', '2025-12-30', -1],
    ['2025-12-31', '2025-12-31', 0],
  ] as const)('counts from %s to %s as %s', (from, to, expected) => {
    expect(daysBetween(from, to)).toBe(expected)
  })
})

describe('monthsBefore', () => {
  it.each([
    ['2025-12-31', '2025-06-30'],
    ['2025-08-31', '2025-02-28'],
    ['2024-08-31', '2024-02-29'],
    ['2025-03-15', '2024-09-15'],
    ['2025-06-01', '2024-12-01'],
    ['2025-12-30', '2025-06-30'],
    ['2026-01-01', '2025-07-01'],
  ] as const)('gives six months before %s as %s', (date, expected) => {
    expect(monthsBefore(date, 6)).toBe(expected)
  })
})

describe('mondayIndex', () => {
  it.each([
    ['2025-06-30', 0],
    ['2025-12-31', 2],
    ['2025-12-28', 6],
    ['2025-12-27', 5],
  ] as const)('places %s at index %s', (date, expected) => {
    expect(mondayIndex(date)).toBe(expected)
  })
})

describe('date formats', () => {
  it.each([
    ['2025-12-26', 'Dec', '26 Dec', 'Fri 26 Dec', 'Fri 26 Dec 2025'],
    ['2025-06-30', 'Jun', '30 Jun', 'Mon 30 Jun', 'Mon 30 Jun 2025'],
    ['2025-09-07', 'Sep', '7 Sep', 'Sun 7 Sep', 'Sun 7 Sep 2025'],
    ['2026-01-01', 'Jan', '1 Jan', 'Thu 1 Jan', 'Thu 1 Jan 2026'],
  ] as const)('prints %s', (date, month, dayMonth, weekdayDate, full) => {
    expect([
      monthName(date),
      formatDayMonth(date),
      formatWeekdayDate(date),
      formatFullDate(date),
    ]).toEqual([month, dayMonth, weekdayDate, full])
  })
})

describe('formatDayRange', () => {
  it.each([
    ['2026-04-11', '2026-10-11', '11 Apr – 11 Oct 2026'],
    ['2025-10-11', '2026-04-11', '11 Oct 2025 – 11 Apr 2026'],
    ['2025-06-27', '2025-06-30', '27 Jun – 30 Jun 2025'],
  ] as const)('prints %s to %s as %s', (first, last, expected) => {
    expect(formatDayRange(first, last)).toBe(expected)
  })
})

describe('in a time zone west of UTC', () => {
  beforeAll(() => {
    vi.stubEnv('TZ', 'America/Los_Angeles')
  })

  afterAll(() => {
    vi.unstubAllEnvs()
  })

  it('reads every part of a date from its UTC calendar day', () => {
    expect([
      new Date('2026-01-01').getDate(),
      formatFullDate('2026-01-01'),
      formatDayMonth('2025-12-01'),
      mondayIndex('2025-12-01'),
      monthName('2025-12-01'),
      monthsBefore('2026-01-01', 6),
      isoWeekOf('2026-01-05'),
    ]).toEqual([31, 'Thu 1 Jan 2026', '1 Dec', 0, 'Dec', '2025-07-01', '2026-W02'])
  })

  it('formats months identically in a time zone behind UTC', async () => {
    vi.resetModules()
    const months = await import('./iso-dates')

    expect([
      months.addMonths('2025-12', 1),
      months.lastDayOfMonth('2025-07'),
      months.formatMonth('2025-07'),
      months.formatFullMonth('2025-07'),
    ]).toEqual(['2026-01', '2025-07-31', 'Jul 2025', 'July 2025'])
  })
})

describe('month helpers', () => {
  it('adds months across year boundaries', () =>
    expect([addMonths('2025-12', 1), addMonths('2026-01', -13), addMonths('2025-06', 12)]).toEqual([
      '2026-01',
      '2024-12',
      '2026-06',
    ]))

  it('finds the last day of a month including leap February', () =>
    expect(['2024-02', '2025-02', '2025-12'].map(lastDayOfMonth)).toEqual([
      '2024-02-29',
      '2025-02-28',
      '2025-12-31',
    ]))

  it('formats short and full month names', () =>
    expect([formatMonth('2025-12'), formatFullMonth('2021-08')]).toEqual([
      'Dec 2025',
      'August 2021',
    ]))

  it('formats month spans', () =>
    expect([
      formatMonthSpan('2020-01', '2026-10'),
      formatMonthSpan('2025-06', '2025-12'),
      formatMonthSpan('2025-12', '2025-12'),
    ]).toEqual(['Jan 2020 – Oct 2026', 'Jun – Dec 2025', 'Dec 2025']))
})

describe('ISO weeks', () => {
  it('puts late December days into the next year when their Thursday is there', () =>
    expect(['2025-12-28', '2025-12-29', '2024-12-30', '2019-12-30'].map(isoWeekOf)).toEqual([
      '2025-W52',
      '2026-W01',
      '2025-W01',
      '2020-W01',
    ]))

  it('puts early January days into week 53 of the year before', () =>
    expect(['2021-01-01', '2027-01-01', '2027-01-03', '2027-01-04'].map(isoWeekOf)).toEqual([
      '2020-W53',
      '2026-W53',
      '2026-W53',
      '2027-W01',
    ]))

  it('numbers the weeks inside a year', () =>
    expect(
      [
        '2025-06-27',
        '2026-01-05',
        '2026-03-01',
        '2026-11-23',
        '2026-11-29',
        '2026-12-01',
        '2020-12-31',
        '2026-12-28',
      ].map(isoWeekOf)
    ).toEqual([
      '2025-W26',
      '2026-W02',
      '2026-W09',
      '2026-W48',
      '2026-W48',
      '2026-W49',
      '2020-W53',
      '2026-W53',
    ]))

  it('gives 2020, 2026 and 2032 a week 53', () =>
    expect([2019, 2020, 2021, 2024, 2025, 2026, 2027, 2032].map(weeksInYear)).toEqual([
      52, 53, 52, 52, 52, 53, 52, 53,
    ]))

  it('finds the Monday of a week', () =>
    expect(
      ['2026-W01', '2026-W48', '2026-W49', '2026-W53', '2020-W53', '2025-W01', '2027-W01'].map(
        mondayOfWeek
      )
    ).toEqual([
      '2025-12-29',
      '2026-11-23',
      '2026-11-30',
      '2026-12-28',
      '2020-12-28',
      '2024-12-30',
      '2027-01-04',
    ]))
})
