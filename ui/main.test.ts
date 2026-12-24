import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { STORAGE_KEYS } from './constants'
import { SettingName, Theme } from './models/generated/domain-models'
import { enumService, preferencesService } from './services/api'

const { checkAuth } = vi.hoisted(() => ({ checkAuth: vi.fn() }))

vi.mock('./services/api', () => ({
  enumService: { getAll: vi.fn() },
  preferencesService: { get: vi.fn(), saveSetting: vi.fn() },
}))
vi.mock('./composables/use-auth-state', () => ({ useAuthState: () => ({ checkAuth }) }))
vi.mock('./app.vue', () => ({ default: {} }))
vi.mock('./router/index', () => ({
  default: { install: vi.fn(), isReady: () => new Promise(() => {}) },
}))

const start = async () => {
  await import('./main')
  await flushPromises()
}

describe('main', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
    localStorage.clear()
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

  it('should check the sign-in before a page has loaded', async () => {
    await start()

    expect(checkAuth).toHaveBeenCalledOnce()
  })

  it('should ask for the platform names before a page has loaded', async () => {
    await start()

    expect(enumService.getAll).toHaveBeenCalledOnce()
  })

  it('should keep the browser choices when the server does not answer', async () => {
    localStorage.setItem(STORAGE_KEYS.SUMMARY_INTERVAL, 'monthly')
    vi.mocked(preferencesService.get).mockRejectedValue(new Error('Bad Gateway'))

    await start()

    expect(localStorage.getItem(STORAGE_KEYS.SUMMARY_INTERVAL)).toBe('monthly')
  })
})
