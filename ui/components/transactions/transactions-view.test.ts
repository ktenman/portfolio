import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import TransactionsView from './transactions-view.vue'
import { Platform, SettingName } from '../../models/generated/domain-models'
import { preferencesService, transactionsService } from '../../services/api'
import { createTransactionDto } from '../../tests/fixtures'
import { renderWithProviders } from '../../tests/test-utils'

vi.mock('../../services/api')

const open = async () => {
  const wrapper = renderWithProviders(TransactionsView)
  await flushPromises()
  return wrapper
}

describe('transactions-view', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    vi.mocked(transactionsService.getPlatforms).mockResolvedValue(['LHV', 'TREZOR'])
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

  it('should ask only for the filtered transactions when a filter is stored', async () => {
    localStorage.setItem('portfolio_selected_transaction_platforms', '["TREZOR"]')
    localStorage.setItem('portfolio_selected_transaction_platforms_available', '["LHV","TREZOR"]')

    await open()

    expect(
      vi.mocked(transactionsService.getAll).mock.calls.map(([platforms]) => platforms)
    ).toEqual([['TREZOR']])
  })

  it('should show the platform buttons of the last visit until the platforms load', async () => {
    localStorage.setItem('portfolio_selected_transaction_platforms_available', '["LHV","TREZOR"]')
    vi.mocked(transactionsService.getPlatforms).mockReturnValue(new Promise(() => {}))

    const wrapper = await open()

    expect(wrapper.findAll('.platform-buttons .platform-btn.active')).toHaveLength(2)
  })

  it('should say that the transactions on screen could not be refreshed', async () => {
    const wrapper = await open()
    vi.mocked(transactionsService.getAll).mockRejectedValue(new Error('Bad Gateway'))

    await wrapper.queryClient.refetchQueries({ queryKey: ['transactions'] })
    await flushPromises()

    expect([wrapper.find('[role="alert"]').text(), wrapper.findAll('.stat-card').length]).toEqual([
      'Bad Gateway',
      4,
    ])
  })

  it('should not call the list empty when it could not be loaded', async () => {
    vi.mocked(transactionsService.getAll).mockRejectedValue(new Error('Bad Gateway'))

    const wrapper = await open()

    expect(wrapper.text()).not.toContain('No transactions found')
  })

  it('should filter by an Until date typed by hand', async () => {
    const wrapper = await open()

    await wrapper.find('#untilDate').setValue('2026-02-07')
    await flushPromises()

    expect(vi.mocked(transactionsService.getAll).mock.lastCall?.[2]).toBe('2026-02-07')
  })
})
