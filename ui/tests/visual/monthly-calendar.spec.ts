import { test, expect, type Page } from '@playwright/test'
import { API_ENDPOINTS } from '../../constants/api'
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

const stubMissingSeptember: RouteStub = async page => {
  await page.route(apiRoute(API_ENDPOINTS.PORTFOLIO_SUMMARY_SERIES), route =>
    route.fulfill({ json: SERIES_RESPONSE.filter(row => !row.date.startsWith('2025-09')) })
  )
}

const HISTORIES = [
  { name: 'one year', today: FIXTURE_TODAY },
  { name: 'seven years', today: SYNTHETIC_TODAY, stub: stubHistory(SEVEN_YEARS) },
  { name: 'long history', today: SYNTHETIC_TODAY, stub: stubHistory(LONG_HISTORY) },
  {
    name: 'open month after a gap',
    today: SYNTHETIC_TODAY,
    stub: stubHistory(SEVEN_YEARS.filter(row => row.date !== '2026-09-30')),
  },
]

const calendar = (page: Page) => page.locator('.monthly-profit-calendar')

const openMonthly = (page: Page, today: string, stub?: RouteStub) =>
  openInterval(page, 'monthly', today, stub)

const nextFrame = (page: Page) =>
  page.evaluate(
    () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  )

test('the monthly summary shows the calendar and month rows', async ({ page }) => {
  await openMonthly(page, FIXTURE_TODAY)
  await freeze(page)
  await expect(page).toHaveScreenshot('summary-monthly.png', await routeShot(page))
})

test('the monthly calendar fits the narrowest wide layout', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'monthly-tablet')
  await page.setViewportSize(NARROWEST_WIDE)
  await openMonthly(page, FIXTURE_TODAY)
  await freeze(page)
  await expect(calendar(page)).toHaveScreenshot('calendar-769.png')
})

test('the monthly calendar fits small phones', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'monthly-mobile')
  await page.setViewportSize(PHONE)
  await openMonthly(page, FIXTURE_TODAY)
  await freeze(page)
  await expect(calendar(page)).toHaveScreenshot('calendar-375.png')
  await page.setViewportSize(SMALL_PHONE)
  await expect(calendar(page)).toHaveScreenshot('calendar-320.png')
})

test('seven years of months fit the calendar', async ({ page }, testInfo) => {
  if (testInfo.project.name === 'monthly-mobile') await page.setViewportSize(PHONE)
  await openMonthly(page, SYNTHETIC_TODAY, stubHistory(SEVEN_YEARS))
  await freeze(page)
  await expect(calendar(page)).toHaveScreenshot('seven-years.png')
})

test('a long history grows the calendar without clipping', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'monthly-tablet')
  if (testInfo.project.name === 'monthly-mobile') await page.setViewportSize(SMALL_PHONE)
  await openMonthly(page, SYNTHETIC_TODAY, stubHistory(LONG_HISTORY))
  await freeze(page)
  const clip = await calendar(page).boundingBox()
  await expect(page).toHaveScreenshot('long-history.png', { fullPage: true, clip: clip! })
})

test('a missing month draws a dashed slot and a two-month interval', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'monthly-tablet')
  await openMonthly(page, FIXTURE_TODAY, stubMissingSeptember)
  if (testInfo.project.name === 'monthly-desktop') {
    await page.locator('.calendar-grid [aria-label^="October 2025,"]').click()
    await page.mouse.move(0, 0)
  }
  await freeze(page)
  await expect(calendar(page)).toHaveScreenshot('missing-month.png')
})

test.describe('layout', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'monthly-desktop')
  })

  for (const history of HISTORIES) {
    test(`the ${history.name} fits every viewport without sideways scroll or clipping`, async ({
      page,
    }) => {
      await openMonthly(page, history.today, history.stub)
      for (const viewport of LAYOUT_VIEWPORTS) {
        await page.setViewportSize(viewport)
        await expect
          .configure({ soft: true })
          .poll(() => layoutProblems(page, '.monthly-profit-calendar', '.month-cell'), {
            message: `${viewport.width}×${viewport.height}`,
            timeout: LAYOUT_TIMEOUT_MS,
          })
          .toEqual([])
      }
    })
  }

  test('seven years of months fit a 375 by 667 phone screen', async ({ page }) => {
    await openMonthly(page, SYNTHETIC_TODAY, stubHistory(SEVEN_YEARS))
    await page.setViewportSize(PHONE)
    await nextFrame(page)
    const height = await calendar(page).evaluate(card => card.getBoundingClientRect().height)
    expect(height).toBeLessThanOrEqual(PHONE.height)
  })
})
