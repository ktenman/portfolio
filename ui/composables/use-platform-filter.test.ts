import { beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { SettingName, Theme } from '../models/generated/domain-models'

const { saveSetting } = vi.hoisted(() => ({ saveSetting: vi.fn() }))

vi.mock('../services/api', () => ({
  preferencesService: {
    saveSetting: async (name: SettingName, value: unknown) => saveSetting(name, value),
  },
}))

const KEY = 'portfolio_selected_platforms'

const setup = async (available: string[], stored?: string[]) => {
  if (stored) localStorage.setItem(KEY, JSON.stringify(stored))
  vi.resetModules()
  const { usePlatformFilter } = await import('./use-platform-filter')
  const { recallSettings, writeLocal } = await import('./use-setting')
  const platforms = ref(available)
  const filter = effectScope().run(() =>
    usePlatformFilter(SettingName.INSTRUMENT_PLATFORMS, platforms)
  )!
  const recall = async (saved?: string[]) => {
    const settings = saved ? { INSTRUMENT_PLATFORMS: saved } : {}
    await recallSettings(Promise.resolve({ owner: 'õie', theme: Theme.AUTO, settings }))
    await flushPromises()
  }
  await nextTick()
  return { platforms, recall, writeLocal, ...filter }
}

describe('usePlatformFilter', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    localStorage.clear()
  })

  it('should select all platforms when available platforms populate', async () => {
    const { platforms, selectedPlatforms } = await setup([])
    const before = selectedPlatforms.value

    platforms.value = ['LIGHTYEAR', 'TRADING212']

    expect([before, selectedPlatforms.value]).toEqual([[], ['LIGHTYEAR', 'TRADING212']])
  })

  it('should not change selection when available platforms are empty', async () => {
    const { platforms, selectedPlatforms } = await setup(['LIGHTYEAR'])

    platforms.value = []

    expect(selectedPlatforms.value).toEqual(['LIGHTYEAR'])
  })

  it('should remove platform when already selected', async () => {
    const { selectedPlatforms, togglePlatform } = await setup(['LIGHTYEAR', 'TRADING212'])

    togglePlatform('LIGHTYEAR')

    expect(selectedPlatforms.value).toEqual(['TRADING212'])
  })

  it('should add platform when not selected', async () => {
    const { selectedPlatforms, togglePlatform } = await setup(
      ['BINANCE', 'LIGHTYEAR', 'TRADING212'],
      ['LIGHTYEAR']
    )

    togglePlatform('TRADING212')

    expect(selectedPlatforms.value).toEqual(['LIGHTYEAR', 'TRADING212'])
  })

  it('should clear all when all are selected', async () => {
    const { selectedPlatforms, toggleAllPlatforms } = await setup(['LIGHTYEAR', 'TRADING212'])

    toggleAllPlatforms()

    expect(selectedPlatforms.value).toEqual([])
  })

  it('should select all when some are deselected', async () => {
    const { selectedPlatforms, toggleAllPlatforms } = await setup(
      ['LIGHTYEAR', 'TRADING212', 'BINANCE'],
      ['LIGHTYEAR']
    )

    toggleAllPlatforms()

    expect(selectedPlatforms.value).toEqual(['LIGHTYEAR', 'TRADING212', 'BINANCE'])
  })

  it('should select all again after clearing all', async () => {
    const { selectedPlatforms, toggleAllPlatforms } = await setup(['LIGHTYEAR', 'TRADING212'])

    toggleAllPlatforms()
    toggleAllPlatforms()

    expect(selectedPlatforms.value).toEqual(['LIGHTYEAR', 'TRADING212'])
  })

  it('should leave none selected after the last one is unticked', async () => {
    const { selectedPlatforms, togglePlatform } = await setup(
      ['LIGHTYEAR', 'TRADING212'],
      ['LIGHTYEAR']
    )

    togglePlatform('LIGHTYEAR')

    expect(selectedPlatforms.value).toEqual([])
  })

  it('should select only the platform ticked after clearing all', async () => {
    const { selectedPlatforms, toggleAllPlatforms, togglePlatform } = await setup([
      'LIGHTYEAR',
      'TRADING212',
    ])

    toggleAllPlatforms()
    togglePlatform('TRADING212')

    expect(selectedPlatforms.value).toEqual(['TRADING212'])
  })

  it('should remove invalid platforms when available platforms change', async () => {
    const { platforms, selectedPlatforms } = await setup(
      ['LIGHTYEAR', 'TRADING212', 'BINANCE'],
      ['TRADING212', 'BINANCE']
    )

    platforms.value = ['LIGHTYEAR', 'TRADING212']

    expect(selectedPlatforms.value).toEqual(['TRADING212'])
  })

  it('should select all when all selected platforms become invalid', async () => {
    const { selectedPlatforms } = await setup(['LIGHTYEAR', 'TRADING212'], ['BINANCE'])

    expect(selectedPlatforms.value).toEqual(['LIGHTYEAR', 'TRADING212'])
  })

  it('should save all platforms as an empty list', async () => {
    const { togglePlatform } = await setup(['LIGHTYEAR', 'TRADING212'], ['LIGHTYEAR'])

    togglePlatform('TRADING212')
    await flushPromises()

    expect(saveSetting.mock.calls).toEqual([[SettingName.INSTRUMENT_PLATFORMS, []]])
  })

  it('should tick a platform that appears later when all were ticked', async () => {
    const { platforms, selectedPlatforms } = await setup(['LIGHTYEAR'])

    platforms.value = ['LHV', 'LIGHTYEAR']

    expect(selectedPlatforms.value).toEqual(['LHV', 'LIGHTYEAR'])
  })

  it('should leave a platform that appears later unticked when only some were ticked', async () => {
    const { platforms, selectedPlatforms } = await setup(['LIGHTYEAR', 'TRADING212'], ['LIGHTYEAR'])

    platforms.value = ['LHV', 'LIGHTYEAR', 'TRADING212']

    expect(selectedPlatforms.value).toEqual(['LIGHTYEAR'])
  })

  it('should turn a stored list of every platform into all', async () => {
    const { recall } = await setup(['LIGHTYEAR', 'TRADING212'], ['TRADING212', 'LIGHTYEAR'])

    await recall()

    expect([localStorage.getItem(KEY), saveSetting.mock.calls]).toEqual(['[]', []])
  })

  it('should turn a saved list of every platform into all', async () => {
    const { recall } = await setup(['LIGHTYEAR', 'TRADING212'])

    await recall(['TRADING212', 'LIGHTYEAR'])

    expect([localStorage.getItem(KEY), saveSetting.mock.calls]).toEqual([
      '[]',
      [[SettingName.INSTRUMENT_PLATFORMS, []]],
    ])
  })

  it('should prefer the saved platforms over a stored list of every platform', async () => {
    const { recall, selectedPlatforms } = await setup(
      ['LIGHTYEAR', 'TRADING212'],
      ['LIGHTYEAR', 'TRADING212']
    )

    await recall(['TRADING212'])

    expect([selectedPlatforms.value, saveSetting.mock.calls]).toEqual([['TRADING212'], []])
  })

  it('should show saved platforms that replace as many others', async () => {
    const { recall, selectedPlatforms } = await setup(
      ['BINANCE', 'LIGHTYEAR', 'TRADING212'],
      ['LIGHTYEAR']
    )
    const before = selectedPlatforms.value

    await recall(['BINANCE'])

    expect([before, selectedPlatforms.value]).toEqual([['LIGHTYEAR'], ['BINANCE']])
  })

  it('should not offer the last known platforms of another filter', async () => {
    await setup(['BINANCE', 'LIGHTYEAR'])
    const { usePlatformFilter } = await import('./use-platform-filter')

    const funds = effectScope().run(() => usePlatformFilter(SettingName.ETF_FUNDS, ref([])))!

    expect(funds.selectedPlatforms.value).toEqual([])
  })

  it('should follow a pick made in another tab after Clear All', async () => {
    const { selectedPlatforms, toggleAllPlatforms, writeLocal } = await setup(['LHV', 'TREZOR'])
    toggleAllPlatforms()
    await nextTick()
    const cleared = selectedPlatforms.value

    writeLocal(SettingName.INSTRUMENT_PLATFORMS, ['LHV'])
    await nextTick()

    expect([cleared, selectedPlatforms.value]).toEqual([[], ['LHV']])
  })

  it('should keep a pick made in another tab that covers an older list of platforms', async () => {
    const { writeLocal } = await setup(['LIGHTYEAR'])

    writeLocal(SettingName.INSTRUMENT_PLATFORMS, ['LIGHTYEAR'])
    await flushPromises()

    expect(localStorage.getItem(KEY)).toBe('["LIGHTYEAR"]')
  })

  it('should select the last known platforms before they load', async () => {
    await setup(['LIGHTYEAR', 'TRADING212'])

    const { selectedPlatforms } = await setup([])

    expect(selectedPlatforms.value).toEqual(['LIGHTYEAR', 'TRADING212'])
  })

  it('should offer the last known platforms before they load', async () => {
    await setup(['LIGHTYEAR', 'TRADING212'])

    const { options } = await setup([])

    expect(options.value).toEqual(['LIGHTYEAR', 'TRADING212'])
  })

  it('should keep the same array when the available platforms reload unchanged', async () => {
    const { platforms, selectedPlatforms } = await setup(['LIGHTYEAR', 'TRADING212'])
    const before = selectedPlatforms.value

    platforms.value = ['LIGHTYEAR', 'TRADING212']

    expect(selectedPlatforms.value).toBe(before)
  })

  it('should filter by nothing when every platform is selected', async () => {
    const { activePlatforms, togglePlatform } = await setup(['LIGHTYEAR', 'TRADING212'])
    const all = activePlatforms.value

    togglePlatform('LIGHTYEAR')

    expect([all, activePlatforms.value]).toEqual([undefined, ['TRADING212']])
  })
})
