import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { computed, ref } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import type { EtfDetailDto } from '../../models/generated/domain-models'
import { toasts } from '../../composables/use-toast'
import { useTransactionPlatforms } from '../../composables/use-transaction-platforms'
import { diversificationService, instrumentsService } from '../../services/api'
import { createInstrumentDto } from '../../tests/fixtures'
import { deferred } from '../../tests/test-utils'
import { createEtf } from './allocation-table-fixture'
import DiversificationCalculator from './diversification-calculator.vue'
import type { CachedState } from './types'

vi.mock('@tanstack/vue-query', async importOriginal => ({
  ...(await importOriginal<typeof import('@tanstack/vue-query')>()),
  useQuery: vi.fn(),
  useQueryClient: vi.fn(),
}))
vi.mock('../../services/api')
vi.mock('../../composables/use-transaction-platforms')

const listFunds = (funds: EtfDetailDto[] | undefined) => {
  const data = ref(funds)
  vi.mocked(useQuery).mockReturnValue({
    data,
    isLoading: ref(false),
    dataUpdatedAt: ref(0),
  } as unknown as ReturnType<typeof useQuery>)
  return data
}

const listPlatforms = () => {
  const platforms = ref<string[]>([])
  const isPending = ref(true)
  vi.mocked(useTransactionPlatforms).mockReturnValue({
    availablePlatforms: computed(() => platforms.value),
    isPending,
  })
  return { platforms, isPending }
}

const stored = (...allocations: CachedState['allocations']): CachedState => ({
  allocations,
  inputMode: 'percentage',
})

const openPage = async () => {
  const wrapper = mount(DiversificationCalculator)
  await flushPromises()
  return wrapper
}

const table = (wrapper: VueWrapper) => wrapper.findComponent({ name: 'AllocationTable' })

const shown = (wrapper: VueWrapper) => ({
  table: table(wrapper).exists(),
  spinner: wrapper.find('.spinner-border').exists(),
  error: wrapper.find('.alert-danger').exists(),
})

const onlyTable = { table: true, spinner: false, error: false }
const onlySpinner = { table: false, spinner: true, error: false }
const onlyError = { table: false, spinner: false, error: true }

describe('DiversificationCalculator with a stored table', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    localStorage.clear()
    toasts.value = []
    listFunds([createEtf(), createEtf({ instrumentId: 2 })])
    listPlatforms()
    vi.mocked(instrumentsService.getAll).mockReturnValue(new Promise(() => {}))
  })

  afterEach(() => vi.useRealTimers())

  it('shows no table to edit until the stored one is known', async () => {
    const answer = deferred<CachedState>()
    vi.mocked(diversificationService.getConfig).mockReturnValue(answer.promise)
    const wrapper = await openPage()
    const before = shown(wrapper)

    answer.resolve(stored())
    await flushPromises()

    expect([before, shown(wrapper)]).toEqual([onlySpinner, onlyTable])
  })

  it('shows an error and no table when it fails to load', async () => {
    vi.mocked(diversificationService.getConfig).mockRejectedValue(new Error('Päring aegus'))

    expect(shown(await openPage())).toEqual(onlyError)
  })

  it('asks again once the funds are listed when the first request fails', async () => {
    const funds = listFunds(undefined)
    vi.mocked(diversificationService.getConfig)
      .mockRejectedValueOnce(new Error('Bad Gateway'))
      .mockResolvedValue(stored())
    const wrapper = await openPage()

    funds.value = [createEtf()]
    await flushPromises()

    expect(shown(wrapper)).toEqual(onlyTable)
  })

  it.each([
    ['the funds fail to load', undefined],
    ['no fund is listed', []],
  ])('shows an error and no table when %s', async (_, funds) => {
    listFunds(funds)

    expect(shown(await openPage())).toEqual(onlyError)
  })

  it.each([
    [
      'tells how many stored funds are no longer listed',
      199,
      ['1 ETF(s) were removed because they are not available'],
    ],
    ['tells nothing when every stored fund is listed', 2, []],
  ])('%s', async (_, instrumentId, messages) => {
    vi.mocked(diversificationService.getConfig).mockResolvedValue(
      stored({ instrumentId: 1, value: 90 }, { instrumentId, value: 10 })
    )

    await openPage()

    expect(toasts.value.map(toast => toast.message)).toEqual(messages)
  })

  it('tells nothing about the stored funds once the page is left', async () => {
    const answer = deferred<CachedState>()
    vi.mocked(diversificationService.getConfig).mockReturnValue(answer.promise)
    const wrapper = await openPage()
    wrapper.unmount()

    answer.resolve(stored({ instrumentId: 199, value: 100 }))
    await flushPromises()

    expect(toasts.value).toEqual([])
  })

  it('asks for the stored table while the funds still load', async () => {
    listFunds(undefined)

    await openPage()

    expect(diversificationService.getConfig).toHaveBeenCalledOnce()
  })

  it('fills in the stored table when the funds arrive after it', async () => {
    const funds = listFunds(undefined)
    vi.mocked(diversificationService.getConfig).mockResolvedValue(
      stored({ instrumentId: 1, value: 35 })
    )
    const wrapper = await openPage()

    funds.value = [createEtf()]
    await flushPromises()

    expect(table(wrapper).props('allocations')).toEqual([{ instrumentId: 1, value: 35 }])
  })

  it('waits for the platforms and ticks them all when nothing is stored', async () => {
    const { platforms, isPending } = listPlatforms()
    const wrapper = await openPage()
    const before = shown(wrapper)

    platforms.value = ['LHV', 'SWEDBANK']
    isPending.value = false
    await flushPromises()

    expect([
      before,
      shown(wrapper),
      table(wrapper)
        .findAll('.platform-btn.active')
        .map(button => button.text()),
    ]).toEqual([onlySpinner, onlyTable, ['LHV', 'Swedbank']])
  })

  it('asks for no instruments when nothing is stored and no platform is known', async () => {
    const { isPending } = listPlatforms()
    isPending.value = false

    await openPage()

    expect(instrumentsService.getAll).not.toHaveBeenCalled()
  })

  it('shows the last edit after leaving and coming straight back', async () => {
    let config = stored({ instrumentId: 1, value: 100 })
    vi.mocked(diversificationService.getConfig).mockImplementation(async () => config)
    vi.mocked(diversificationService.saveConfig).mockImplementation(async edited => {
      config = edited
      return edited
    })
    const left = await openPage()
    table(left).vm.$emit('update:allocation', 0, { instrumentId: 1, value: 35 })
    left.unmount()

    const wrapper = await openPage()

    expect(table(wrapper).props('allocations')).toEqual([{ instrumentId: 1, value: 35 }])
  })

  it('calculates nothing once the page is left', async () => {
    vi.useFakeTimers()
    vi.mocked(diversificationService.getConfig).mockResolvedValue(stored())
    const wrapper = await openPage()
    table(wrapper).vm.$emit('update:allocation', 0, { instrumentId: 1, value: 35 })

    wrapper.unmount()
    vi.runAllTimers()

    expect(diversificationService.calculate).not.toHaveBeenCalled()
  })

  it.each([
    ['totalInvestment', 2500],
    ['optimizeEnabled', true],
    ['buyOnlyEnabled', true],
    ['actionDisplayMode', 'amount'],
  ])('shows and saves a changed %s', async (option, value) => {
    vi.mocked(diversificationService.getConfig).mockResolvedValue(stored())
    const wrapper = await openPage()

    await table(wrapper).vm.$emit(`update:${option}`, value)
    const shownValue = table(wrapper).props(option)
    wrapper.unmount()
    await flushPromises()

    expect([shownValue, vi.mocked(diversificationService.saveConfig).mock.lastCall]).toEqual([
      value,
      [expect.objectContaining({ [option]: value })],
    ])
  })

  it.each([
    ['a row is removed', 'remove', 1],
    ['the table is cleared', 'clear'],
    ['the portfolio is loaded', 'loadPortfolio'],
    ['a platform is ticked', 'togglePlatform', 'LHV'],
    ['every platform is ticked', 'toggleAllPlatforms'],
  ])('saves the table after %s', async (_, event, ...details) => {
    vi.mocked(diversificationService.getConfig).mockResolvedValue(
      stored({ instrumentId: 1, value: 60 }, { instrumentId: 2, value: 40 })
    )
    vi.mocked(instrumentsService.getAll).mockResolvedValue({
      instruments: [createInstrumentDto({ id: 2, currentValue: 300 })],
      portfolioXirr: null,
    })
    const wrapper = await openPage()

    table(wrapper).vm.$emit(event, ...details)
    await flushPromises()
    wrapper.unmount()
    await flushPromises()

    expect(diversificationService.saveConfig).toHaveBeenCalledOnce()
  })

  it('saves the table that is imported', async () => {
    vi.mocked(diversificationService.getConfig).mockResolvedValue(stored())
    const wrapper = await openPage()
    const imported = stored({ instrumentId: 2, value: 40 })
    table(wrapper).vm.$emit('import')
    await vi.dynamicImportSettled()

    wrapper.findComponent({ name: 'ConfigDialog' }).vm.$emit('import', imported)
    await flushPromises()
    wrapper.unmount()
    await flushPromises()

    expect(diversificationService.saveConfig).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining(imported)
    )
  })

  it.each(['export', 'import'])('loads the %s dialog once it is opened', async mode => {
    vi.mocked(diversificationService.getConfig).mockResolvedValue(stored())
    const wrapper = await openPage()
    const dialogs = () =>
      wrapper.findAllComponents({ name: 'ConfigDialog' }).map(dialog => dialog.props('mode'))
    const before = dialogs()

    table(wrapper).vm.$emit(mode)
    await vi.dynamicImportSettled()

    expect([before, dialogs()]).toEqual([[], [mode]])
  })

  describe('calculates without the pause kept for typing', () => {
    const calculations = () => vi.mocked(diversificationService.calculate).mock.calls

    it('the stored table, before the values of its platforms arrive', async () => {
      vi.mocked(diversificationService.getConfig).mockResolvedValue({
        ...stored({ instrumentId: 1, value: 100 }),
        selectedPlatforms: ['LHV'],
      })

      await openPage()

      expect(calculations()).toEqual([[[{ instrumentId: 1, percentage: 100 }]]])
    })

    it('the portfolio that is loaded', async () => {
      vi.mocked(diversificationService.getConfig).mockResolvedValue(stored())
      const wrapper = await openPage()
      vi.mocked(instrumentsService.getAll).mockResolvedValue({
        instruments: [createInstrumentDto({ id: 2, currentValue: 300 })],
        portfolioXirr: null,
      })

      table(wrapper).vm.$emit('loadPortfolio')
      await flushPromises()

      expect(calculations()).toEqual([[[{ instrumentId: 2, percentage: 100 }]]])
    })

    it('the table that is imported', async () => {
      vi.mocked(diversificationService.getConfig).mockResolvedValue(stored())
      const wrapper = await openPage()
      table(wrapper).vm.$emit('import')
      await vi.dynamicImportSettled()

      wrapper
        .findComponent({ name: 'ConfigDialog' })
        .vm.$emit('import', stored({ instrumentId: 2, value: 40 }))
      await flushPromises()

      expect(calculations()).toEqual([[[{ instrumentId: 2, percentage: 40 }]]])
    })
  })

  it('calculates an edited percentage only once typing stops', async () => {
    vi.mocked(diversificationService.getConfig).mockResolvedValue(stored())
    const wrapper = await openPage()

    table(wrapper).vm.$emit('update:allocation', 0, { instrumentId: 1, value: 35 })
    await flushPromises()

    expect(diversificationService.calculate).not.toHaveBeenCalled()
  })

  it('keeps an edit when the funds are listed again', async () => {
    const funds = listFunds([createEtf()])
    vi.mocked(diversificationService.getConfig).mockResolvedValue(
      stored({ instrumentId: 1, value: 100 })
    )
    const wrapper = await openPage()
    table(wrapper).vm.$emit('update:allocation', 0, { instrumentId: 1, value: 35 })
    funds.value = []
    await flushPromises()

    funds.value = [createEtf()]
    await flushPromises()

    expect(table(wrapper).props('allocations')).toEqual([{ instrumentId: 1, value: 35 }])
  })
})
