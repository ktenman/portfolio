import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { effectScope } from 'vue'
import { SettingName, Theme, type UserPreferenceDto } from '../models/generated/domain-models'
import { deferred } from '../tests/test-utils'

const { saveSetting } = vi.hoisted(() => ({ saveSetting: vi.fn() }))

vi.mock('../services/api', () => ({
  preferencesService: {
    saveSetting: async (name: SettingName, value: unknown) => saveSetting(name, value),
  },
}))

const INTERVAL_KEY = 'portfolio_summary_interval'
const PLATFORMS_KEY = 'portfolio_selected_summary_platforms'

const load = async () => {
  vi.resetModules()
  return import('./use-setting')
}

const answer = (settings: UserPreferenceDto['settings'], owner = 'õie') =>
  Promise.resolve<UserPreferenceDto>({ owner, theme: Theme.AUTO, settings })

const scoped = <T>(use: () => T) => effectScope().run(use)!

const chooseInOtherTab = (key: string, newValue: string) => {
  localStorage.setItem(key, newValue)
  const event = new StorageEvent('storage', { key, newValue, storageArea: localStorage })
  Object.defineProperty(event, 'isTrusted', { value: true })
  window.dispatchEvent(event)
}

describe('useSetting', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    localStorage.clear()
  })

  it('should save a chosen value and keep it in the browser', async () => {
    const { useSetting } = await load()
    const interval = scoped(() => useSetting<string>(SettingName.SUMMARY_INTERVAL))

    interval.value = 'weekly'
    await flushPromises()

    expect([localStorage.getItem(INTERVAL_KEY), saveSetting.mock.calls]).toEqual([
      'weekly',
      [[SettingName.SUMMARY_INTERVAL, 'weekly']],
    ])
  })

  it('should not write a default to the browser', async () => {
    const { useSetting } = await load()

    const interval = scoped(() => useSetting<string>(SettingName.SUMMARY_INTERVAL))

    expect([interval.value, localStorage.getItem(INTERVAL_KEY)]).toEqual(['daily', null])
  })

  it('should apply a saved value to a mounted page without saving it back', async () => {
    const { useSetting, recallSettings } = await load()
    const interval = scoped(() => useSetting<string>(SettingName.SUMMARY_INTERVAL))

    await recallSettings(answer({ SUMMARY_INTERVAL: 'monthly' }))
    await flushPromises()

    expect([interval.value, saveSetting.mock.calls]).toEqual(['monthly', []])
  })

  it('should apply a saved value to a page opened later', async () => {
    const { useSetting, recallSettings } = await load()

    await recallSettings(answer({ SUMMARY_PLATFORMS: ['LHV'] }))
    const platforms = scoped(() => useSetting<string[]>(SettingName.SUMMARY_PLATFORMS))

    expect(platforms.value).toEqual(['LHV'])
  })

  it('should apply a saved false over a default true', async () => {
    const { useSetting, recallSettings } = await load()
    const compare = scoped(() => useSetting<boolean>(SettingName.BENCHMARK_COMPARE))

    await recallSettings(answer({ BENCHMARK_COMPARE: false }))

    expect(compare.value).toBe(false)
  })

  it('should keep a choice made before the saved ones arrive', async () => {
    const { useSetting, recallSettings } = await load()
    const saved = deferred<UserPreferenceDto>()
    const interval = scoped(() => useSetting<string>(SettingName.SUMMARY_INTERVAL))
    const recalled = recallSettings(saved.promise)

    interval.value = 'weekly'
    await flushPromises()
    saved.resolve(await answer({ SUMMARY_INTERVAL: 'monthly' }))
    await recalled

    expect(interval.value).toBe('weekly')
  })

  it('should upload a browser value the account does not have', async () => {
    localStorage.setItem(PLATFORMS_KEY, '["LHV"]')
    const { recallSettings } = await load()

    await recallSettings(answer({}))
    await flushPromises()

    expect(saveSetting.mock.calls).toEqual([[SettingName.SUMMARY_PLATFORMS, ['LHV']]])
  })

  it('should not upload a value equal to the default', async () => {
    localStorage.setItem(INTERVAL_KEY, 'daily')
    localStorage.setItem(PLATFORMS_KEY, '[]')
    const { recallSettings } = await load()

    await recallSettings(answer({}))
    await flushPromises()

    expect(saveSetting).not.toHaveBeenCalled()
  })

  it('should prefer the saved value over the browser value', async () => {
    localStorage.setItem(INTERVAL_KEY, 'weekly')
    const { recallSettings } = await load()

    await recallSettings(answer({ SUMMARY_INTERVAL: 'monthly' }))
    await flushPromises()

    expect([localStorage.getItem(INTERVAL_KEY), saveSetting.mock.calls]).toEqual(['monthly', []])
  })

  it('should drop the previous users values when the owner changes', async () => {
    localStorage.setItem(PLATFORMS_KEY, '["LHV"]')
    const first = await load()
    await first.recallSettings(answer({ SUMMARY_INTERVAL: 'monthly' }, 'mari'))
    await flushPromises()
    saveSetting.mockClear()
    const { useSetting, recallSettings } = await load()
    const interval = scoped(() => useSetting<string>(SettingName.SUMMARY_INTERVAL))
    const platforms = scoped(() => useSetting<string[]>(SettingName.SUMMARY_PLATFORMS))

    await recallSettings(answer({}, 'jüri'))
    await flushPromises()

    expect([interval.value, platforms.value, saveSetting.mock.calls]).toEqual(['daily', [], []])
  })

  it('should name the new owner only after the previous users values are gone', async () => {
    localStorage.setItem('portfolio_settings_owner', 'ülo')
    localStorage.setItem(INTERVAL_KEY, 'weekly')
    const { recallSettings } = await load()
    const owners: (string | null)[] = []
    window.addEventListener(
      'storage',
      () => owners.push(localStorage.getItem('portfolio_settings_owner')),
      { once: true }
    )

    await recallSettings(answer({}, 'õie'))

    expect([...owners, localStorage.getItem('portfolio_settings_owner')]).toEqual(['ülo', 'õie'])
  })

  it('should drop the previous users unsaved choices when the owner changes', async () => {
    const first = await load()
    await first.recallSettings(answer({}, 'mari'))
    saveSetting.mockRejectedValueOnce(new Error('Serveri viga'))
    scoped(() => first.useSetting<string>(SettingName.SUMMARY_INTERVAL)).value = 'weekly'
    await flushPromises()
    saveSetting.mockClear()
    const { recallSettings } = await load()

    await recallSettings(answer({ SUMMARY_INTERVAL: 'monthly' }, 'jüri'))
    await flushPromises()

    expect([localStorage.getItem(INTERVAL_KEY), saveSetting.mock.calls]).toEqual(['monthly', []])
  })

  it('should keep and resend a choice whose save failed', async () => {
    const first = await load()
    await first.recallSettings(answer({}))
    const chosen = scoped(() => first.useSetting<string>(SettingName.SUMMARY_INTERVAL))
    saveSetting.mockRejectedValueOnce(new Error('Serveri viga'))
    chosen.value = 'weekly'
    await flushPromises()
    saveSetting.mockClear()
    const { recallSettings } = await load()

    await recallSettings(answer({ SUMMARY_INTERVAL: 'monthly' }))
    await flushPromises()

    expect([localStorage.getItem(INTERVAL_KEY), saveSetting.mock.calls]).toEqual([
      'weekly',
      [[SettingName.SUMMARY_INTERVAL, 'weekly']],
    ])
  })

  it('should resend a failed choice that went back to the default', async () => {
    const first = await load()
    const chosen = scoped(() => first.useSetting<string>(SettingName.SUMMARY_INTERVAL))
    chosen.value = 'weekly'
    await flushPromises()
    saveSetting.mockRejectedValueOnce(new Error('Serveri viga'))
    chosen.value = 'daily'
    await flushPromises()
    saveSetting.mockClear()
    const { recallSettings } = await load()

    await recallSettings(answer({ SUMMARY_INTERVAL: 'weekly' }))
    await flushPromises()

    expect(saveSetting.mock.calls).toEqual([[SettingName.SUMMARY_INTERVAL, 'daily']])
  })

  it.each([
    [SettingName.SUMMARY_PLATFORMS, 5],
    [SettingName.CALCULATOR, []],
  ])('should ignore a saved %s of the wrong kind', async (name, value) => {
    const { SETTINGS, useSetting, recallSettings } = await load()
    const setting = scoped(() => useSetting(name))

    await recallSettings(answer({ [name]: value }))

    expect(setting.value).toEqual(SETTINGS[name].fallback)
  })

  it('should not upload a damaged browser value', async () => {
    localStorage.setItem(PLATFORMS_KEY, '{"õ":1}')
    const { recallSettings } = await load()

    await recallSettings(answer({}))
    await flushPromises()

    expect(saveSetting).not.toHaveBeenCalled()
  })

  it('should follow the account again once a choice is saved', async () => {
    const first = await load()
    scoped(() => first.useSetting<string>(SettingName.SUMMARY_INTERVAL)).value = 'weekly'
    await flushPromises()
    saveSetting.mockClear()
    const { recallSettings } = await load()

    await recallSettings(answer({ SUMMARY_INTERVAL: 'monthly' }))
    await flushPromises()

    expect([localStorage.getItem(INTERVAL_KEY), saveSetting.mock.calls]).toEqual(['monthly', []])
  })

  it('should follow the account again when only an older save failed', async () => {
    const first = await load()
    const interval = scoped(() => first.useSetting<string>(SettingName.SUMMARY_INTERVAL))
    saveSetting.mockRejectedValueOnce(new Error('Serveri viga'))
    interval.value = 'weekly'
    interval.value = 'monthly'
    await flushPromises()
    saveSetting.mockClear()
    const { recallSettings } = await load()

    await recallSettings(answer({ SUMMARY_INTERVAL: 'daily' }))
    await flushPromises()

    expect([localStorage.getItem(INTERVAL_KEY), saveSetting.mock.calls]).toEqual(['daily', []])
  })

  it('should keep a choice the new user made before the saved ones arrive', async () => {
    const first = await load()
    await first.recallSettings(answer({}, 'mari'))
    const { useSetting, recallSettings } = await load()
    const interval = scoped(() => useSetting<string>(SettingName.SUMMARY_INTERVAL))
    interval.value = 'weekly'
    await flushPromises()

    await recallSettings(answer({ SUMMARY_INTERVAL: 'monthly' }, 'jüri'))
    await flushPromises()

    expect([interval.value, localStorage.getItem(INTERVAL_KEY)]).toEqual(['weekly', 'weekly'])
  })

  it('should find every choice made before the release', async () => {
    const { SETTINGS } = await load()

    expect(Object.values(SETTINGS).map(({ key }) => key)).toEqual([
      'portfolio_selected_summary_platforms',
      'portfolio_summary_interval',
      'portfolio_summary_chart_range',
      'portfolio_summary_chart_mode',
      'portfolio_summary_chart_hidden_lines',
      'portfolio_selected_transaction_platforms',
      'portfolio_selected_quick_date',
      'portfolio_transactions_from_date',
      'portfolio_transactions_until_date',
      'portfolio_selected_platforms',
      'portfolio_show_active_only',
      'portfolio_price_change_period',
      'portfolio_selected_etfs',
      'portfolio_etf_breakdown_platforms',
      'portfolio_etf_breakdown_tab',
      'portfolio_etf_breakdown_view',
      'portfolio_diversification_breakdown_tab',
      'portfolio_diversification_breakdown_view',
      'portfolio_benchmark_compare',
      'calculator-form',
      'poff-city',
    ])
  })

  it('should keep the browser values when the saved ones cannot be read', async () => {
    localStorage.setItem(INTERVAL_KEY, 'weekly')
    const { recallSettings } = await load()

    await recallSettings(Promise.resolve(null))
    await flushPromises()

    expect([localStorage.getItem(INTERVAL_KEY), saveSetting.mock.calls]).toEqual(['weekly', []])
  })

  it('should send two quick choices for one setting in order', async () => {
    const { useSetting } = await load()
    const first = deferred<void>()
    saveSetting.mockReturnValueOnce(first.promise)
    const interval = scoped(() => useSetting<string>(SettingName.SUMMARY_INTERVAL))

    interval.value = 'weekly'
    interval.value = 'monthly'
    await flushPromises()
    const pending = saveSetting.mock.calls.length
    first.resolve()
    await flushPromises()

    expect([pending, saveSetting.mock.calls.map(call => call[1])]).toEqual([
      1,
      ['weekly', 'monthly'],
    ])
  })

  it('should save a choice that undoes one made in another tab', async () => {
    const { useSetting, recallSettings } = await load()
    const interval = scoped(() => useSetting<string>(SettingName.SUMMARY_INTERVAL))
    await recallSettings(answer({ SUMMARY_INTERVAL: 'daily' }))
    chooseInOtherTab(INTERVAL_KEY, 'weekly')

    interval.value = 'daily'
    await flushPromises()

    expect(saveSetting.mock.calls).toEqual([[SettingName.SUMMARY_INTERVAL, 'daily']])
  })

  it('should keep a choice made in another tab while the saved ones are on their way', async () => {
    const { useSetting, recallSettings } = await load()
    const interval = scoped(() => useSetting<string>(SettingName.SUMMARY_INTERVAL))
    const saved = deferred<UserPreferenceDto | null>()
    const recalled = recallSettings(saved.promise)
    chooseInOtherTab(INTERVAL_KEY, 'monthly')

    saved.resolve(await answer({ SUMMARY_INTERVAL: 'weekly' }))
    await recalled

    expect([interval.value, localStorage.getItem(INTERVAL_KEY)]).toEqual(['monthly', 'monthly'])
  })

  it('should save a choice again because another device may have changed it', async () => {
    const { useSetting, recallSettings } = await load()
    const interval = scoped(() => useSetting<string>(SettingName.SUMMARY_INTERVAL))
    await recallSettings(answer({ SUMMARY_INTERVAL: 'daily' }))

    interval.value = 'daily'
    await flushPromises()

    expect(saveSetting.mock.calls).toEqual([[SettingName.SUMMARY_INTERVAL, 'daily']])
  })

  it('should resend a chosen default whose save failed', async () => {
    const first = await load()
    saveSetting.mockRejectedValueOnce(new Error('Serveri viga'))
    scoped(() => first.useSetting<string>(SettingName.SUMMARY_INTERVAL)).value = 'daily'
    await flushPromises()
    saveSetting.mockClear()
    const { recallSettings } = await load()

    await recallSettings(answer({ SUMMARY_INTERVAL: 'monthly' }))
    await flushPromises()

    expect(saveSetting.mock.calls).toEqual([[SettingName.SUMMARY_INTERVAL, 'daily']])
  })

  it('should resend a repeated choice when only its first save finished', async () => {
    const { useSetting } = await load()
    const first = deferred<void>()
    saveSetting.mockReturnValueOnce(first.promise).mockReturnValue(new Promise(() => {}))
    const interval = scoped(() => useSetting<string>(SettingName.SUMMARY_INTERVAL))
    interval.value = 'weekly'
    interval.value = 'monthly'
    interval.value = 'weekly'
    await flushPromises()
    first.resolve()
    await flushPromises()
    saveSetting.mockReset()
    const { recallSettings } = await load()

    await recallSettings(answer({ SUMMARY_INTERVAL: 'monthly' }))
    await flushPromises()

    expect(saveSetting.mock.calls).toEqual([[SettingName.SUMMARY_INTERVAL, 'weekly']])
  })

  it('should keep a choice made as the page closes', async () => {
    const { useSetting } = await load()
    const page = effectScope()
    const interval = page.run(() => useSetting<string>(SettingName.SUMMARY_INTERVAL))!
    page.stop()

    interval.value = 'weekly'
    await flushPromises()

    expect(localStorage.getItem(INTERVAL_KEY)).toBe('weekly')
  })

  it('should change nothing in the browser when the answer has no settings', async () => {
    const { recallSettings } = await load()
    await recallSettings(answer({ SUMMARY_PLATFORMS: ['LHV'] }))
    const before = { ...localStorage }

    const [recalled] = await Promise.allSettled([
      recallSettings(Promise.resolve({ theme: Theme.DARK } as UserPreferenceDto)),
    ])

    expect([recalled.status, { ...localStorage }]).toEqual(['fulfilled', before])
  })

  it('should not change the default when a form is edited in place', async () => {
    const { useSetting, SETTINGS } = await load()
    const form = scoped(() => useSetting<{ years: number }>(SettingName.CALCULATOR))

    form.value.years = 12

    expect(SETTINGS.CALCULATOR.fallback.years).toBe(30)
  })
})
