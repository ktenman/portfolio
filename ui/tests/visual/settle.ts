import {
  type Locator,
  type Page,
  type PageAssertionsToHaveScreenshotOptions,
} from '@playwright/test'

const SETTLE_POLL_INTERVAL_MS = 400
const SETTLE_REQUIRED_SAMPLES = 4
const SETTLE_TIMEOUT_MS = 20000
const MAX_CAPTURE_HEIGHT = 12000

const FREEZE_STYLES = [
  '.currency-value { overflow: hidden; }',
  '.monaco-editor .lines-content .core-guide-indent.indent-active { box-shadow: 1px 0 0 0 var(--indent-color) inset; }',
].join('\n')

async function waitForValueToSettle(
  page: Page,
  label: string,
  measure: () => Promise<string | number>
): Promise<void> {
  const deadline = Date.now() + SETTLE_TIMEOUT_MS
  let lastValue = await measure()
  let stableSamples = 1
  while (stableSamples < SETTLE_REQUIRED_SAMPLES) {
    if (Date.now() > deadline) {
      throw new Error(
        `${label} did not settle within ${SETTLE_TIMEOUT_MS}ms, last measured ${lastValue}`
      )
    }
    await page.waitForTimeout(SETTLE_POLL_INTERVAL_MS)
    const value = await measure()
    stableSamples = value === lastValue ? stableSamples + 1 : 1
    lastValue = value
  }
}

export function waitForPageToSettle(page: Page): Promise<void> {
  return waitForValueToSettle(page, 'Page signature', () =>
    page.evaluate(() => {
      const hash = (text: string) => {
        let accumulator = 0
        for (let index = 0; index < text.length; index += 1) {
          accumulator = (accumulator * 31 + text.charCodeAt(index)) | 0
        }
        return accumulator
      }
      const paintedCanvases = Array.from(document.querySelectorAll('canvas'), canvas =>
        hash(canvas.toDataURL())
      )
      return [document.documentElement.scrollHeight, ...paintedCanvases].join(':')
    })
  )
}

export function waitForBoxHeightToSettle(page: Page, target: Locator): Promise<void> {
  return waitForValueToSettle(page, 'Element height in px', async () =>
    Math.round((await target.boundingBox())?.height ?? -1)
  )
}

export async function openRoute(page: Page, path: string): Promise<void> {
  await page.goto(path)
  await page.waitForLoadState('networkidle')
  await waitForPageToSettle(page)
}

async function loadLazyImages(page: Page): Promise<void> {
  await page.evaluate(() =>
    Promise.allSettled(
      Array.from(document.querySelectorAll<HTMLImageElement>('img[loading=lazy]'), image => {
        image.loading = 'eager'
        return image.decode()
      })
    )
  )
}

export async function freeze(page: Page): Promise<void> {
  await loadLazyImages(page)
  await page.route('**/api/**', route => route.abort())
  await page.addStyleTag({ content: FREEZE_STYLES })
}

export async function settleAndFreeze(page: Page): Promise<void> {
  await waitForPageToSettle(page)
  await freeze(page)
}

export async function routeShot(page: Page): Promise<PageAssertionsToHaveScreenshotOptions> {
  const width = await page.evaluate(() => document.documentElement.scrollWidth)
  return {
    fullPage: true,
    clip: { x: 0, y: 0, width, height: MAX_CAPTURE_HEIGHT },
    mask: [page.locator('canvas')],
  }
}
