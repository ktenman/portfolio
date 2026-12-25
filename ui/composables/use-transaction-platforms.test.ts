import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { transactionsService } from '../services/api'
import { renderWithProviders } from '../tests/test-utils'
import { useTransactionPlatforms } from './use-transaction-platforms'

vi.mock('../services/api')

const read = async () => {
  const seen: ReturnType<typeof useTransactionPlatforms>[] = []
  const Reader = defineComponent(() => {
    seen.push(useTransactionPlatforms())
    return () => h('p')
  })
  renderWithProviders(Reader)
  await flushPromises()
  return [seen[0].isPending.value, seen[0].availablePlatforms.value]
}

describe('useTransactionPlatforms', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(transactionsService.getPlatforms).mockResolvedValue(['LHV', 'TREZOR'])
  })

  it('should list the platforms of the transactions', async () => {
    expect(await read()).toEqual([false, ['LHV', 'TREZOR']])
  })
})
