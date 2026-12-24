import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { ref } from 'vue'
import type { AllocationInput } from '../components/diversification/types'
import type { InstrumentsResponse } from '../models/generated/domain-models'
import { instrumentsService } from '../services/api'
import { createInstrumentDto } from '../tests/fixtures'
import { deferred } from '../tests/test-utils'
import { useDiversificationPlatforms } from './use-diversification-platforms'

vi.mock('../services/api')

const worth = (currentValue: number): InstrumentsResponse => ({
  instruments: [createInstrumentDto({ id: 1, currentValue })],
  portfolioXirr: null,
})

describe('useDiversificationPlatforms', () => {
  const tickThen = async (next: string) => {
    const older = deferred<InstrumentsResponse>()
    vi.mocked(instrumentsService.getAll)
      .mockReturnValueOnce(older.promise)
      .mockResolvedValueOnce(worth(200))
    const allocations = ref<AllocationInput[]>([{ instrumentId: 1, value: 100 }])
    const { togglePlatform } = useDiversificationPlatforms({
      allocations,
      availablePlatforms: ref(['LHV', 'LIGHTYEAR']),
      onChanged: vi.fn(),
    })
    void togglePlatform('LHV')
    await togglePlatform(next)
    return { older, allocations }
  }

  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('keeps the values of the newest platforms when an older answer arrives last', async () => {
    const { older, allocations } = await tickThen('LIGHTYEAR')

    older.resolve(worth(50))
    await flushPromises()

    expect(allocations.value[0].currentValue).toBe(200)
  })

  it('keeps the values of the newest platforms when an older load fails last', async () => {
    const { older, allocations } = await tickThen('LIGHTYEAR')

    older.reject(new Error('Päring aegus'))
    await flushPromises()

    expect(allocations.value[0].currentValue).toBe(200)
  })

  it('shows zero when the values of the ticked platform fail to load', async () => {
    vi.mocked(instrumentsService.getAll)
      .mockResolvedValueOnce(worth(200))
      .mockRejectedValueOnce(new Error('Päring aegus'))
    const allocations = ref<AllocationInput[]>([{ instrumentId: 1, value: 100 }])
    const { setPlatforms } = useDiversificationPlatforms({
      allocations,
      availablePlatforms: ref(['LHV', 'LIGHTYEAR']),
      onChanged: vi.fn(),
    })
    await setPlatforms(['LHV'])

    await setPlatforms(['LIGHTYEAR'])

    expect(allocations.value[0].currentValue).toBe(0)
  })

  describe('when the values of the same platforms fail to load again', () => {
    const setup = () => {
      const allocations = ref<AllocationInput[]>([{ instrumentId: 1, value: 100 }])
      const platforms = useDiversificationPlatforms({
        allocations,
        availablePlatforms: ref(['LHV', 'LIGHTYEAR']),
        onChanged: vi.fn(),
      })
      return { ...platforms, allocations }
    }

    it('keeps the values that were shown', async () => {
      vi.mocked(instrumentsService.getAll)
        .mockResolvedValueOnce(worth(200))
        .mockRejectedValueOnce(new Error('Päring aegus'))
      const { setPlatforms, syncCurrentValues, allocations } = setup()
      await setPlatforms(['LHV'])

      await syncCurrentValues()

      expect(allocations.value[0].currentValue).toBe(200)
    })

    it('keeps the values that Load showed in the meantime', async () => {
      const failing = deferred<InstrumentsResponse>()
      vi.mocked(instrumentsService.getAll).mockReturnValueOnce(failing.promise)
      const { setPlatforms, rememberValues, allocations } = setup()
      const opening = setPlatforms(['LHV'])
      rememberValues(worth(300).instruments)

      failing.reject(new Error('Päring aegus'))
      await opening

      expect(allocations.value[0].currentValue).toBe(300)
    })
  })

  it('asks only for the ticked platforms', async () => {
    await tickThen('LIGHTYEAR')

    expect(vi.mocked(instrumentsService.getAll).mock.calls).toEqual([
      [['LHV']],
      [['LHV', 'LIGHTYEAR']],
    ])
  })

  it('shows no values when the only platform is unticked before its answer arrives', async () => {
    const { older, allocations } = await tickThen('LHV')

    older.resolve(worth(50))
    await flushPromises()

    expect(allocations.value[0].currentValue).toBeUndefined()
  })
})
