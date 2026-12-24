import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { diversificationService } from '../services/api'
import { deferred } from '../tests/test-utils'
import type { CachedState } from '../components/diversification/types'
import { useDiversificationConfig } from './use-diversification-config'
import { toasts } from './use-toast'

vi.mock('../services/api')

const table = (value: number): CachedState => ({
  allocations: [{ instrumentId: 1, value }],
  inputMode: 'percentage',
})

const openPage = (getConfig = () => table(40)) => {
  let page!: ReturnType<typeof useDiversificationConfig>
  const wrapper = mount(
    defineComponent({
      setup() {
        page = useDiversificationConfig(getConfig)
        return () => null
      },
    })
  )
  return { ...page, leave: () => wrapper.unmount() }
}

const asksBeforeClosing = () => {
  const closing = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(closing)
  return closing.defaultPrevented
}

enableAutoUnmount(afterEach)

describe('useDiversificationConfig', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    toasts.value = []
    vi.mocked(diversificationService.saveConfig).mockResolvedValue(table(40))
  })

  afterEach(() => vi.useRealTimers())

  it('saves a change at once when the page is left', async () => {
    const { markDirty, leave } = openPage()
    markDirty()

    leave()
    await flushPromises()

    expect(diversificationService.saveConfig).toHaveBeenCalledExactlyOnceWith(table(40))
  })

  it('reads the stored table only after the running save has ended', async () => {
    const saving = deferred<CachedState>()
    vi.mocked(diversificationService.saveConfig).mockReturnValue(saving.promise)
    const { markDirty, leave } = openPage()
    markDirty()
    leave()
    const loading = openPage().loadConfig()
    await flushPromises()
    const readsDuringSave = vi.mocked(diversificationService.getConfig).mock.calls.length

    saving.resolve(table(40))
    await loading

    expect([
      readsDuringSave,
      vi.mocked(diversificationService.getConfig).mock.calls.length,
    ]).toEqual([0, 1])
  })

  it('saves the newest table after the running save has ended', async () => {
    const saving = deferred<CachedState>()
    vi.mocked(diversificationService.saveConfig).mockReturnValueOnce(saving.promise)
    let value = 40
    const { markDirty } = openPage(() => table(value))
    markDirty()
    await vi.advanceTimersByTimeAsync(1000)
    value = 55
    markDirty()
    await vi.advanceTimersByTimeAsync(1000)
    const savesDuringFirst = vi.mocked(diversificationService.saveConfig).mock.calls.length

    saving.resolve(table(40))
    await flushPromises()

    expect([savesDuringFirst, vi.mocked(diversificationService.saveConfig).mock.lastCall]).toEqual([
      1,
      [table(55)],
    ])
  })

  it('saves once more however many changes are made during a running save', async () => {
    const saving = deferred<CachedState>()
    vi.mocked(diversificationService.saveConfig).mockReturnValueOnce(saving.promise)
    let value = 40
    const { markDirty } = openPage(() => table(value))
    markDirty()
    await vi.advanceTimersByTimeAsync(1000)
    value = 55
    markDirty()
    await vi.advanceTimersByTimeAsync(1000)
    value = 60
    markDirty()
    await vi.advanceTimersByTimeAsync(1000)

    saving.resolve(table(40))
    await flushPromises()

    expect(vi.mocked(diversificationService.saveConfig).mock.calls).toEqual([
      [table(40)],
      [table(60)],
    ])
  })

  it('tries only once more however many changes wait behind a save that fails', async () => {
    const saving = deferred<CachedState>()
    vi.mocked(diversificationService.saveConfig)
      .mockReturnValueOnce(saving.promise)
      .mockRejectedValue(new Error('Päring aegus'))
    const { markDirty } = openPage()
    markDirty()
    await vi.advanceTimersByTimeAsync(1000)
    markDirty()
    await vi.advanceTimersByTimeAsync(1000)
    markDirty()
    await vi.advanceTimersByTimeAsync(1000)

    saving.reject(new Error('Päring aegus'))
    await flushPromises()

    expect(diversificationService.saveConfig).toHaveBeenCalledTimes(2)
  })

  it('sends no save when the one before it already stored the newest table', async () => {
    const saving = deferred<CachedState>()
    vi.mocked(diversificationService.saveConfig).mockReturnValueOnce(saving.promise)
    const { markDirty } = openPage()
    markDirty()
    await vi.advanceTimersByTimeAsync(1000)
    markDirty()
    await vi.advanceTimersByTimeAsync(1000)
    markDirty()

    saving.resolve(table(40))
    await vi.advanceTimersByTimeAsync(1000)

    expect(diversificationService.saveConfig).toHaveBeenCalledTimes(2)
  })

  it('warns about a change that is made while an older one is being saved', async () => {
    const saving = deferred<CachedState>()
    vi.mocked(diversificationService.saveConfig).mockReturnValueOnce(saving.promise)
    const { markDirty } = openPage()
    markDirty()
    await vi.advanceTimersByTimeAsync(1000)
    markDirty()
    saving.resolve(table(40))
    await flushPromises()

    expect(asksBeforeClosing()).toBe(true)
  })

  it('warns after the page is left until its last change is saved', async () => {
    const saving = deferred<CachedState>()
    vi.mocked(diversificationService.saveConfig).mockReturnValueOnce(saving.promise)
    const { markDirty, leave } = openPage()
    markDirty()
    await vi.advanceTimersByTimeAsync(1000)
    markDirty()
    leave()
    const asksWhileSaving = asksBeforeClosing()

    saving.resolve(table(40))
    await flushPromises()

    expect([asksWhileSaving, asksBeforeClosing()]).toEqual([true, false])
  })

  it('tells that the last change of a left page is lost and warns no more', async () => {
    vi.mocked(diversificationService.saveConfig).mockRejectedValueOnce(new Error('Päring aegus'))
    const { markDirty, leave } = openPage()
    markDirty()

    leave()
    await flushPromises()

    expect([toasts.value.map(toast => toast.message), asksBeforeClosing()]).toEqual([
      ['Could not save the last change in Diversification'],
      false,
    ])
  })

  it('shows a failed save and warns until a later one succeeds', async () => {
    vi.mocked(diversificationService.saveConfig).mockRejectedValueOnce(new Error('Päring aegus'))
    const { markDirty, saveFailed } = openPage()
    markDirty()
    await vi.advanceTimersByTimeAsync(1000)
    const afterFailure = [saveFailed.value, asksBeforeClosing()]

    markDirty()
    await vi.advanceTimersByTimeAsync(1000)

    expect([afterFailure, [saveFailed.value, asksBeforeClosing()]]).toEqual([
      [true, true],
      [false, false],
    ])
  })

  it('does not warn once every change is saved', async () => {
    const { markDirty } = openPage()
    markDirty()
    await vi.advanceTimersByTimeAsync(1000)

    expect(asksBeforeClosing()).toBe(false)
  })
})
