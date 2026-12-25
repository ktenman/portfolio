import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { STORAGE_KEYS } from './constants'
import { SettingName, Theme } from './models/generated/domain-models'
import { enumService, preferencesService } from './services/api'
import { deferred } from './tests/test-utils'
import { keepSnapshot } from './utils/query-snapshot'

vi.mock('./services/api', () => ({
  enumService: { getAll: vi.fn() },
  preferencesService: { get: vi.fn(), saveSetting: vi.fn() },
}))
vi.mock('./utils/query-snapshot')
vi.mock('./app.vue', () => ({ default: { template: '<p>Õnne</p>' } }))
vi.mock('./router/index', () => ({ default: { install: vi.fn(), isReady: vi.fn() } }))

const start = async () => {
  await import('./main')
  await flushPromises()
}

describe('main', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
    localStorage.clear()
    document.body.innerHTML = '<div id="app"></div>'
    vi.mocked(keepSnapshot).mockResolvedValue()
    vi.mocked(preferencesService.get).mockResolvedValue({
      owner: 'õie',
      theme: Theme.DARK,
      settings: { [SettingName.SUMMARY_INTERVAL]: 'weekly' },
    })
  })

  it('should bring the theme and the choices in one request before a page has loaded', async () => {
    await start()

    expect([
      vi.mocked(preferencesService.get).mock.calls.length,
      localStorage.getItem(STORAGE_KEYS.SUMMARY_INTERVAL),
      document.documentElement.getAttribute('data-theme'),
    ]).toEqual([1, 'weekly', 'dark'])
  })

  it('should ask for the platform names before a page has loaded', async () => {
    await start()

    expect(enumService.getAll).toHaveBeenCalledOnce()
  })

  it('should show the page once the figures of the last visit are back', async () => {
    const restored = deferred<void>()
    vi.mocked(keepSnapshot).mockReturnValue(restored.promise)
    await start()
    const before = document.body.textContent

    restored.resolve()
    await flushPromises()

    expect([before, document.body.textContent]).toEqual(['', 'Õnne'])
  })

  it('should keep the browser choices when the server does not answer', async () => {
    localStorage.setItem(STORAGE_KEYS.SUMMARY_INTERVAL, 'monthly')
    vi.mocked(preferencesService.get).mockRejectedValue(new Error('Bad Gateway'))

    await start()

    expect(localStorage.getItem(STORAGE_KEYS.SUMMARY_INTERVAL)).toBe('monthly')
  })
})
