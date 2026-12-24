import { expect, type Page } from '@playwright/test'
import type { PeriodInterval } from '../../composables/use-summary-interval'
import { API_ENDPOINTS } from '../../constants/api'
import { STORAGE_KEYS } from '../../constants/storage-keys'
import type { PortfolioSummaryDto } from '../../models/generated/domain-models'
import { addDays, daysBetween } from '../../utils/iso-dates'
import { openRoute } from './settle'
import { apiRoute, type RouteStub } from './stub'
import { stubShell } from './shell-fixture'
import { stubEnums } from './enums-fixture'
import { stubPortfolioSummary } from './summary-fixture'

export const FIXTURE_TODAY = '2026-01-15T12:00:00Z'
export const SYNTHETIC_TODAY = '2026-10-17T12:00:00Z'
export const PHONE = { width: 375, height: 667 }
export const SMALL_PHONE = { width: 320, height: 568 }
export const NARROWEST_WIDE = { width: 769, height: 1024 }
const TOUCH_PX = 44
const COMPACT_MAX_WIDTH = 768
const PHONE_MAX_WIDTH = 575
const LAYOUT_TIMEOUT_MS = 5000
const SERIES_ROWS = 184
const HISTORICAL_ROWS = 30
const START_VALUE = 100000
const CYCLE = [0.1, 0.6, 1.7, 3.7, 7.5, -0.1, -0.6, -1.7, -3.7, -7.5]
const LONG_HISTORY_TARGETS: Record<string, number> = { '2009-03': 150, '2009-04': -60 }

export const LAYOUT_VIEWPORTS = [
  [1440, 900],
  [1280, 800],
  [1180, 820],
  [1100, 800],
  [1024, 768],
  [900, 1024],
  [769, 1024],
  [768, 1024],
  [390, 844],
  [375, 667],
  [320, 568],
].map(([width, height]) => ({ width, height }))

const datesBetween = (from: string, to: string) =>
  Array.from({ length: daysBetween(from, to) + 1 }, (_, index) => addDays(from, index))

const cycleTarget = (month: string) =>
  CYCLE[(Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1) % CYCLE.length]

const cents = (amount: number) => Math.round(amount * 100) / 100

const summaryOn = (date: string, value: number, previous: number): PortfolioSummaryDto => ({
  date,
  totalValue: cents(value),
  xirrAnnualReturn: 0.0812,
  realizedProfit: 0,
  unrealizedProfit: cents(cents(value) - START_VALUE),
  totalProfit: cents(cents(value) - START_VALUE),
  earningsPerDay: 12.5,
  earningsPerMonth: 380.21,
  totalProfitChange24h: cents(cents(value) - cents(previous)),
  totalProfitChange24hPercent: ((cents(value) - cents(previous)) / cents(previous)) * 100,
})

const compound = (from: string, to: string, target: (month: string) => number) => {
  const dates = datesBetween(from, to)
  const days = new Map<string, number>()
  dates.slice(1).forEach(date => days.set(date.slice(0, 7), (days.get(date.slice(0, 7)) ?? 0) + 1))
  const values = [START_VALUE]
  dates.slice(1).forEach(date => {
    const month = date.slice(0, 7)
    values.push(values[values.length - 1] * (1 + target(month) / 100) ** (1 / days.get(month)!))
  })
  return dates.map((date, index) => summaryOn(date, values[index], values[Math.max(index - 1, 0)]))
}

export const SEVEN_YEARS = compound('2019-12-31', '2026-10-16', cycleTarget)

export const LONG_HISTORY = compound(
  '2008-12-31',
  '2026-10-16',
  month => LONG_HISTORY_TARGETS[month] ?? cycleTarget(month)
).filter(row => row.date < '2014-11-20' || row.date > '2015-02-10')

export const stubHistory =
  (rows: PortfolioSummaryDto[]): RouteStub =>
  async page => {
    const newest = [...rows].reverse()
    await page.route(apiRoute(API_ENDPOINTS.PORTFOLIO_SUMMARY_SERIES), route =>
      route.fulfill({
        json:
          new URL(route.request().url()).searchParams.get('range') === 'MAX'
            ? newest
            : newest.slice(0, SERIES_ROWS),
      })
    )
    await page.route(apiRoute(API_ENDPOINTS.PORTFOLIO_SUMMARY_CURRENT), route =>
      route.fulfill({ json: newest[0] })
    )
    await page.route(apiRoute(API_ENDPOINTS.PORTFOLIO_SUMMARY_HISTORICAL), route =>
      route.fulfill({
        json: {
          content: newest.slice(0, HISTORICAL_ROWS),
          totalPages: 1,
          totalElements: HISTORICAL_ROWS,
          size: HISTORICAL_ROWS,
          number: 0,
        },
      })
    )
  }

export async function openInterval(
  page: Page,
  interval: PeriodInterval,
  today: string,
  stub?: RouteStub
): Promise<void> {
  await stubShell(page)
  await stubEnums(page)
  await stubPortfolioSummary(page)
  await stub?.(page)
  await page.clock.setFixedTime(today)
  await page.addInitScript(({ key, value }) => localStorage.setItem(key, value), {
    key: STORAGE_KEYS.SUMMARY_INTERVAL,
    value: interval,
  })
  await openRoute(page, '/')
  await expect(page.locator(`.${interval}-profit-calendar:not([aria-hidden])`)).toBeVisible()
  await page.mouse.move(0, 0)
}

const layoutProblems = (page: Page, card: string, cell: string) => {
  const { width } = page.viewportSize()!
  return page.evaluate(
    ({ card, cell, touch, isCompact, isPhone }) => {
      const root = document.documentElement
      const sideways =
        root.scrollWidth > root.clientWidth
          ? [`page scrolls sideways by ${root.scrollWidth - root.clientWidth}px`]
          : []
      const box = document.querySelector(`${card}:not([aria-hidden])`)!.getBoundingClientRect()
      const clipped = Array.from(document.querySelectorAll(cell))
        .filter(
          item =>
            item.scrollWidth > item.clientWidth || item.getBoundingClientRect().right > box.right
        )
        .map(item => `${item.getAttribute('aria-label') ?? item.textContent?.trim()} clips`)
      const targets = Array.from(
        document.querySelectorAll(`[aria-label="Interval"] button, ${card} .period-buttons button`)
      ).filter(target => target.getClientRects().length > 0)
      const tapHeight = (target: Element) =>
        Math.max(
          target.getBoundingClientRect().height,
          parseFloat(getComputedStyle(target, '::before').height) || 0
        )
      const short = isCompact
        ? targets
            .filter(target => tapHeight(target) < touch)
            .map(
              target =>
                `${target.getAttribute('aria-label') ?? target.textContent?.trim()} is ${tapHeight(target)}px tall to tap`
            )
        : []
      const segments = Array.from(
        document.querySelectorAll('[aria-label="Interval"] button'),
        segment => segment.getBoundingClientRect()
      )
      const uneven =
        isPhone &&
        (Math.abs(segments[0].left - box.left) > 1 ||
          Math.abs(segments[segments.length - 1].right - box.right) > 1 ||
          segments.some(segment => Math.abs(segment.width - segments[0].width) > 1))
      const split = uneven
        ? [
            `Interval segments span ${segments.map(({ left, right }) => `${left}–${right}`).join(' and ')} over a ${box.left}–${box.right} card`,
          ]
        : []
      const overlaps = (a: DOMRect, b: DOMRect) =>
        a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
      const crowded = Array.from(document.querySelectorAll('.period-panel'))
        .filter(panel => panel.getClientRects().length > 0)
        .flatMap(panel => {
          const label = panel.querySelector('.period-label')!
          const range = document.createRange()
          range.selectNodeContents(label)
          const arrows = Array.from(panel.querySelectorAll('.period-buttons button'), arrow =>
            arrow.getBoundingClientRect()
          )
          return Array.from(range.getClientRects()).some(line =>
            arrows.some(arrow => overlaps(line, arrow))
          )
            ? [`${label.textContent} runs under the arrows`]
            : []
        })
      return [...sideways, ...clipped, ...short, ...split, ...crowded]
    },
    {
      card,
      cell,
      touch: TOUCH_PX,
      isCompact: width <= COMPACT_MAX_WIDTH,
      isPhone: width <= PHONE_MAX_WIDTH,
    }
  )
}

export const expectFit = (page: Page, card: string, cell: string) => {
  const { width, height } = page.viewportSize()!
  return expect
    .configure({ soft: true })
    .poll(() => layoutProblems(page, card, cell), {
      message: `${width}×${height}`,
      timeout: LAYOUT_TIMEOUT_MS,
    })
    .toEqual([])
}
