import { test, expect, type Page } from '@playwright/test'
import { API_ENDPOINTS } from '../../constants/api'
import { isoWeekOf } from '../../utils/iso-dates'
import { freeze, routeShot } from './settle'
import { apiRoute, type RouteStub } from './stub'
import { SERIES_RESPONSE } from './summary-fixture'
import {
  FIXTURE_TODAY,
  LAYOUT_TIMEOUT_MS,
  LAYOUT_VIEWPORTS,
  LONG_HISTORY,
  NARROWEST_WIDE,
  PHONE,
  SEVEN_YEARS,
  SMALL_PHONE,
  SYNTHETIC_TODAY,
  layoutProblems,
  openInterval,
  stubHistory,
} from './profit-history'

const CARD = '.weekly-profit-calendar'

const stubMissingWeek: RouteStub = async page => {
  await page.route(apiRoute(API_ENDPOINTS.PORTFOLIO_SUMMARY_SERIES), route =>
    route.fulfill({ json: SERIES_RESPONSE.filter(row => isoWeekOf(row.date) !== '2025-W38') })
  )
}

const HISTORIES = [
  { name: 'one year', today: FIXTURE_TODAY },
  { name: 'seven years', today: SYNTHETIC_TODAY, stub: stubHistory(SEVEN_YEARS) },
  { name: 'long history', today: SYNTHETIC_TODAY, stub: stubHistory(LONG_HISTORY) },
  {
    name: 'open week after a gap',
    today: SYNTHETIC_TODAY,
    stub: stubHistory(SEVEN_YEARS.filter(row => row.date !== '2026-10-11')),
  },
]

const calendar = (page: Page) => page.locator(CARD)

const openWeekly = (page: Page, today: string, stub?: RouteStub) =>
  openInterval(page, 'weekly', today, stub)

test('the weekly summary shows the month tiles and week rows', async ({ page }) => {
  await openWeekly(page, FIXTURE_TODAY)
  await freeze(page)
  await expect(page).toHaveScreenshot('summary-weekly.png', await routeShot(page))
})

test('the weekly map fits the narrowest wide layout', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'weekly-tablet')
  await page.setViewportSize(NARROWEST_WIDE)
  await openWeekly(page, FIXTURE_TODAY)
  await freeze(page)
  await expect(calendar(page)).toHaveScreenshot('calendar-769.png')
})

test('the weekly card fits small phones', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'weekly-mobile')
  await page.setViewportSize(PHONE)
  await openWeekly(page, FIXTURE_TODAY)
  await freeze(page)
  await expect(calendar(page)).toHaveScreenshot('calendar-375.png')
  await page.setViewportSize(SMALL_PHONE)
  await expect(calendar(page)).toHaveScreenshot('calendar-320.png')
})

test('seven years of weeks show week 53 of 2020', async ({ page }, testInfo) => {
  if (testInfo.project.name === 'weekly-mobile') await page.setViewportSize(PHONE)
  await openWeekly(page, SYNTHETIC_TODAY, stubHistory(SEVEN_YEARS))
  await freeze(page)
  await expect(calendar(page)).toHaveScreenshot('seven-years.png')
})

test('a long history grows the map without clipping', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'weekly-tablet')
  if (testInfo.project.name === 'weekly-mobile') await page.setViewportSize(SMALL_PHONE)
  await openWeekly(page, SYNTHETIC_TODAY, stubHistory(LONG_HISTORY))
  await freeze(page)
  const clip = await calendar(page).boundingBox()
  await expect(page).toHaveScreenshot('long-history.png', { fullPage: true, clip: clip! })
})

test('a missing week draws a dashed slot', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'weekly-tablet')
  await openWeekly(page, FIXTURE_TODAY, stubMissingWeek)
  await freeze(page)
  await expect(calendar(page)).toHaveScreenshot('missing-week.png')
})

test.describe('layout', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'weekly-desktop')
  })

  for (const history of HISTORIES) {
    test(`the ${history.name} fits every viewport without sideways scroll or clipping`, async ({
      page,
    }) => {
      await openWeekly(page, history.today, history.stub)
      for (const viewport of LAYOUT_VIEWPORTS) {
        await page.setViewportSize(viewport)
        await expect
          .configure({ soft: true })
          .poll(() => layoutProblems(page, CARD, '.week-cell'), {
            message: `${viewport.width}×${viewport.height}`,
            timeout: LAYOUT_TIMEOUT_MS,
          })
          .toEqual([])
      }
    })
  }

  test('the placeholder holds the panel and figures row at its loaded height', async ({ page }) => {
    let release!: () => void
    const gate = new Promise<void>(resolve => {
      release = resolve
    })
    const opened = openWeekly(page, FIXTURE_TODAY, async () => {
      await page.route(apiRoute(API_ENDPOINTS.PORTFOLIO_SUMMARY_SERIES), async route => {
        await gate
        await route.fallback()
      })
    })
    const side = calendar(page).locator('.calendar-side')
    await page.locator(`${CARD}[aria-hidden]`).waitFor()
    const placeholder = await side.boundingBox()
    release()
    await opened
    const loaded = await side.boundingBox()
    expect(Math.abs(loaded!.height - placeholder!.height)).toBeLessThan(2)
  })
})
