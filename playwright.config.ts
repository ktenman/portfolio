import { defineConfig, devices } from '@playwright/test'

const DEDICATED = [
  { name: 'holdings-mobile', spec: 'holdings-search', viewport: { width: 390, height: 844 } },
  { name: 'holdings-desktop', spec: 'holdings-search', viewport: { width: 1440, height: 900 } },
  { name: 'monthly-mobile', spec: 'monthly-calendar', viewport: { width: 390, height: 844 } },
  { name: 'monthly-tablet', spec: 'monthly-calendar', viewport: { width: 768, height: 1024 } },
  { name: 'monthly-desktop', spec: 'monthly-calendar', viewport: { width: 1440, height: 900 } },
  { name: 'weekly-mobile', spec: 'weekly-calendar', viewport: { width: 390, height: 844 } },
  { name: 'weekly-tablet', spec: 'weekly-calendar', viewport: { width: 768, height: 1024 } },
  { name: 'weekly-desktop', spec: 'weekly-calendar', viewport: { width: 1440, height: 900 } },
  { name: 'yearly-mobile', spec: 'yearly-calendar', viewport: { width: 390, height: 844 } },
  { name: 'yearly-tablet', spec: 'yearly-calendar', viewport: { width: 768, height: 1024 } },
  { name: 'yearly-desktop', spec: 'yearly-calendar', viewport: { width: 1440, height: 900 } },
  { name: 'period-mobile', spec: 'chart-period', viewport: { width: 390, height: 844 } },
  { name: 'period-desktop', spec: 'chart-period', viewport: { width: 1440, height: 900 } },
]

const DEDICATED_SPECS = [...DEDICATED.map(({ spec }) => `**/${spec}.spec.ts`), '**/scheme.spec.ts']

const DARK = [
  { name: 'mobile-dark', viewport: { width: 390, height: 844 } },
  { name: 'desktop-dark', viewport: { width: 1440, height: 900 } },
]

export default defineConfig({
  testDir: './ui/tests/visual',
  snapshotPathTemplate: 'docs/superpowers/baseline/{arg}-{projectName}{ext}',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90000,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:61234',
    screenshot: 'off',
    reducedMotion: 'reduce',
  },
  webServer: {
    command: 'npm run dev:ui',
    url: 'http://localhost:61234',
    reuseExistingServer: true,
    timeout: 120000,
  },
  expect: {
    timeout: 30000,
    toHaveScreenshot: {
      maxDiffPixels: 0,
      animations: 'disabled',
      caret: 'hide',
      scale: 'css',
    },
  },
  projects: [
    {
      name: 'mobile',
      testIgnore: DEDICATED_SPECS,
      use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 } },
    },
    {
      name: 'tablet',
      testIgnore: DEDICATED_SPECS,
      use: { ...devices['Desktop Chrome'], viewport: { width: 768, height: 1024 } },
    },
    {
      name: 'desktop',
      testIgnore: DEDICATED_SPECS,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    ...DARK.map(({ name, viewport }) => ({
      name,
      grep: /routes\.spec\.ts route |palette\.spec\.ts|scheme\.spec\.ts|log-out\.spec\.ts the Theme menu/,
      use: { ...devices['Desktop Chrome'], viewport, colorScheme: 'dark' as const },
    })),
    ...DEDICATED.map(({ name, spec, viewport }) => ({
      name,
      testMatch: `**/${spec}.spec.ts`,
      snapshotPathTemplate: 'ui/tests/visual/baselines/{arg}-{projectName}{ext}',
      use: { ...devices['Desktop Chrome'], viewport },
    })),
  ],
})
