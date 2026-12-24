import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { flushPromises } from '@vue/test-utils'
import TransactionsView from './transactions-view.vue'
import { Platform, SettingName } from '../../models/generated/domain-models'
import { preferencesService, transactionsService } from '../../services/api'
import { createTransactionDto } from '../../tests/fixtures'
import { renderWithProviders } from '../../tests/test-utils'

vi.mock('../../services/api')
vi.mock('../../composables/use-auth-state', () => ({
  useAuthState: () => ({ isAuthenticated: ref(true) }),
}))

const open = async () => {
  const wrapper = renderWithProviders(TransactionsView)
  await flushPromises()
  return wrapper
}

describe('transactions-view', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    vi.mocked(transactionsService.getAll).mockResolvedValue({
      transactions: [
        createTransactionDto({ id: 1, platform: Platform.LHV }),
        createTransactionDto({ id: 2, platform: Platform.TREZOR }),
      ],
      summary: { totalRealizedProfit: 0, totalUnrealizedProfit: 0, totalProfit: 0, netInvested: 0 },
    })
  })

  it('should save the platforms left after one is unticked', async () => {
    const wrapper = await open()

    await wrapper.find('.platform-buttons .platform-btn').trigger('click')
    await flushPromises()

    expect(vi.mocked(preferencesService.saveSetting).mock.calls).toEqual([
      [SettingName.TRANSACTION_PLATFORMS, ['TREZOR']],
    ])
  })

  it('should ask for the transactions once while nothing is filtered', async () => {
    await open()

    expect(transactionsService.getAll).toHaveBeenCalledOnce()
  })

  it('should ask for the ticked platforms only after one is unticked', async () => {
    const wrapper = await open()

    await wrapper.find('.platform-buttons .platform-btn').trigger('click')
    await flushPromises()

    expect(vi.mocked(transactionsService.getAll).mock.lastCall?.[0]).toEqual(['TREZOR'])
  })

  it('should filter by an Until date typed by hand', async () => {
    const wrapper = await open()

    await wrapper.find('#untilDate').setValue('2026-02-07')
    await flushPromises()

    expect(vi.mocked(transactionsService.getAll).mock.lastCall?.[2]).toBe('2026-02-07')
  })
})
