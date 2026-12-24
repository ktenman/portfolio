/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { STORAGE_KEYS } from '../constants'
import { Theme, type UserPreferenceDto } from '../models/generated/domain-models'
import { deferred } from '../tests/test-utils'

const saved = vi.hoisted(() => ({ save: vi.fn() }))

const preference = (theme: Theme): UserPreferenceDto => ({ owner: 'õie', theme, settings: {} })

vi.mock('../services/api', () => ({
  preferencesService: {
    save: async (theme: Theme) => saved.save(theme),
  },
}))

const loadTheme = async (prefersDark: boolean) => {
  vi.resetModules()
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: prefersDark && query === '(prefers-color-scheme: dark)',
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
  const { useTheme } = await import('./use-theme')
  return useTheme()
}

const themeColor = () => document.querySelector('meta[name="theme-color"]')?.getAttribute('content')

describe('useTheme', () => {
  beforeEach(() => {
    vi.unstubAllGlobals()
    vi.resetAllMocks()
    localStorage.clear()
    window.dispatchEvent(new StorageEvent('storage', { storageArea: localStorage }))
    delete document.documentElement.dataset.theme
    document.head.innerHTML = '<meta name="theme-color" content="">'
  })

  it('should choose auto and follow a dark device when nothing is stored', async () => {
    const { theme, dark } = await loadTheme(true)

    expect([theme.value, dark.value]).toEqual(['auto', true])
  })

  it('should choose auto and follow a light device when nothing is stored', async () => {
    const { theme, dark } = await loadTheme(false)

    expect([theme.value, dark.value]).toEqual(['auto', false])
  })

  it('should go dark on a light device when dark is stored', async () => {
    localStorage.setItem(STORAGE_KEYS.THEME, 'dark')

    const { dark } = await loadTheme(false)

    expect(dark.value).toBe(true)
  })

  it('should treat a stored sepia as auto and store auto in its place', async () => {
    localStorage.setItem(STORAGE_KEYS.THEME, 'sepia')

    const { theme, dark } = await loadTheme(true)
    await nextTick()

    expect([
      theme.value,
      dark.value,
      localStorage.getItem(STORAGE_KEYS.THEME),
      document.documentElement.dataset.theme,
    ]).toEqual(['auto', true, 'auto', 'dark'])
  })

  it('should set the chosen theme and save it', async () => {
    const { theme, choose } = await loadTheme(false)

    choose('dark')
    await flushPromises()

    expect([theme.value, saved.save.mock.calls]).toEqual(['dark', [[Theme.DARK]]])
  })

  it('should save a second choice only after the first save settles', async () => {
    const first = deferred<void>()
    saved.save.mockReturnValueOnce(first.promise)
    const { choose } = await loadTheme(false)

    choose('light')
    choose('dark')
    await flushPromises()
    const pending = [...saved.save.mock.calls]
    first.resolve()
    await flushPromises()

    expect([pending, saved.save.mock.calls]).toEqual([
      [[Theme.LIGHT]],
      [[Theme.LIGHT], [Theme.DARK]],
    ])
  })

  it('should save a second choice after the first save fails', async () => {
    const first = deferred<void>()
    saved.save.mockReturnValueOnce(first.promise)
    const { choose } = await loadTheme(false)

    choose('light')
    choose('dark')
    first.reject(new Error('Serveri viga'))
    await flushPromises()

    expect(saved.save.mock.calls).toEqual([[Theme.LIGHT], [Theme.DARK]])
  })

  it('should keep the chosen theme when saving it fails', async () => {
    saved.save.mockRejectedValue(new Error('Serveri viga'))
    const { theme, choose } = await loadTheme(false)

    choose('dark')
    await flushPromises()

    expect(theme.value).toBe('dark')
  })

  it('should apply a saved dark theme over a local auto', async () => {
    const { theme, recall } = await loadTheme(false)

    await recall(Promise.resolve(preference(Theme.DARK)))

    expect([theme.value, localStorage.getItem(STORAGE_KEYS.THEME)]).toEqual(['dark', 'dark'])
  })

  it('should not save a theme it recalls', async () => {
    const { recall } = await loadTheme(true)

    await recall(Promise.resolve(preference(Theme.LIGHT)))

    expect(saved.save).not.toHaveBeenCalled()
  })

  it('should keep the local theme when the saved one cannot be read', async () => {
    localStorage.setItem(STORAGE_KEYS.THEME, 'light')
    const { theme, recall } = await loadTheme(true)

    await recall(Promise.resolve(null))

    expect(theme.value).toBe('light')
  })

  it('should keep a theme chosen before the saved one arrives', async () => {
    const answer = deferred<UserPreferenceDto>()
    const { theme, choose, recall } = await loadTheme(false)

    const recalled = recall(answer.promise)
    choose('light')
    answer.resolve(preference(Theme.DARK))
    await recalled

    expect(theme.value).toBe('light')
  })

  it('should colour the browser bar dark on a dark device when nothing is stored', async () => {
    await loadTheme(true)
    await nextTick()

    expect(themeColor()).toBe('#191512')
  })

  it('should colour the browser bar light once light is chosen on a dark device', async () => {
    const { choose } = await loadTheme(true)
    choose('light')
    await nextTick()

    expect(themeColor()).toBe('#fcfaf6')
  })

  it('should set the browser bar colour in the page before the app loads', () => {
    const page = readFileSync(join(import.meta.dirname, '..', 'index.html'), 'utf8')

    expect(page).toMatch(
      /<meta content="#fcfaf6" name="theme-color"\/>[\s\S]*prefers-color-scheme: dark/
    )
  })

  it('should read the stored theme in the page before the app loads', () => {
    const page = readFileSync(join(import.meta.dirname, '..', 'index.html'), 'utf8')

    expect(page).toContain(`localStorage.getItem('${STORAGE_KEYS.THEME}')`)
  })
})
