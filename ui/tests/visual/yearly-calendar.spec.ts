import { test, expect, type Page } from '@playwright/test'
import { freeze, routeShot } from './settle'
import {
  FIXTURE_TODAY,
  LAYOUT_VIEWPORTS,
  LONG_HISTORY,
  NARROWEST_WIDE,
  PHONE,
  SEVEN_YEARS,
  SMALL_PHONE,
  SYNTHETIC_TODAY,
  expectFit,
  openInterval,
  stubHistory,
} from './profit-history'

const MILLIONS = LONG_HISTORY.map(row => ({
  ...row,
  totalValue: row.totalValue * 100,
  totalProfit: row.totalProfit * 100,
}))

const HISTORIES = [
  { name: 'one year', today: FIXTURE_TODAY },
  { name: 'many years of millions', today: SYNTHETIC_TODAY, stub: stubHistory(MILLIONS) },
]

const CARD = '.yearly-profit-calendar'

const card = (page: Page) => page.locator(CARD)

const openYears = (page: Page, rows = SEVEN_YEARS) =>
  openInterval(page, 'yearly', SYNTHETIC_TODAY, stubHistory(rows))

test('the yearly summary shows a bar and a row per year', async ({ page }) => {
  await openYears(page)
  await freeze(page)
  await expect(page).toHaveScreenshot('summary-yearly.png', await routeShot(page))
})

test('the yearly bars fit the narrowest wide layout', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'yearly-tablet')
  await page.setViewportSize(NARROWEST_WIDE)
  await openYears(page)
  await freeze(page)
  await expect(card(page)).toHaveScreenshot('calendar-769.png')
})

test('the yearly bars fit small phones', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'yearly-mobile')
  await page.setViewportSize(PHONE)
  await openYears(page)
  await freeze(page)
  await expect(card(page)).toHaveScreenshot('calendar-375.png')
  await page.setViewportSize(SMALL_PHONE)
  await expect(card(page)).toHaveScreenshot('calendar-320.png')
})

test('a long history grows the bars without clipping', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'yearly-tablet')
  if (testInfo.project.name === 'yearly-mobile') await page.setViewportSize(SMALL_PHONE)
  await openYears(page, LONG_HISTORY)
  await freeze(page)
  const clip = await card(page).boundingBox()
  await expect(page).toHaveScreenshot('long-history.png', { fullPage: true, clip: clip! })
})

test('a missing year draws a dashed slot and a two-year interval', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'yearly-tablet')
  await openYears(
    page,
    SEVEN_YEARS.filter(row => !row.date.startsWith('2022'))
  )
  if (testInfo.project.name === 'yearly-desktop') {
    await page.locator('.year-grid:not(.compact) [aria-label^="2023,"]').click()
    await page.mouse.move(0, 0)
  }
  await freeze(page)
  await expect(card(page)).toHaveScreenshot('missing-year.png')
})

test.describe('layout', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'yearly-desktop')
  })

  for (const history of HISTORIES) {
    test(`the bars of ${history.name} fit every viewport without sideways scroll or clipping`, async ({
      page,
    }) => {
      await openInterval(page, 'yearly', history.today, history.stub)
      for (const viewport of LAYOUT_VIEWPORTS) {
        await page.setViewportSize(viewport)
        await expectFit(page, CARD, '.year-row')
      }
    })
  }

  test('the dates of a year that began in March fit the table and the phone card', async ({
    page,
  }) => {
    await openYears(
      page,
      SEVEN_YEARS.filter(row => row.date >= '2026-03-02')
    )
    await expectFit(page, CARD, 'tbody td')
    await page.setViewportSize(SMALL_PHONE)
    await expectFit(page, CARD, '.mobile-card .value')
  })
})
