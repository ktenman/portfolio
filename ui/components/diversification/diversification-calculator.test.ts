import { afterEach, describe, it, expect, vi, beforeEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'
import DiversificationCalculator from './diversification-calculator.vue'
import type { InstrumentDto, InstrumentsResponse } from '../../models/generated/domain-models'
import { createInstrumentDto } from '../../tests/fixtures'

vi.mock('@tanstack/vue-query', () => ({
  useQuery: vi.fn(() => ({
    data: ref([
      {
        instrumentId: 1,
        symbol: 'VGLA:GER:EUR',
        name: 'Vanguard FTSE Global All Cap',
        allocation: 0,
        ter: 0.22,
        annualReturn: 12.5,
        currentPrice: 120.5,
      },
      {
        instrumentId: 2,
        symbol: 'VUAA:GER:EUR',
        name: 'Vanguard S&P 500',
        allocation: 0,
        ter: 0.07,
        annualReturn: 15.0,
        currentPrice: 95.3,
      },
    ]),
    isLoading: ref(false),
    dataUpdatedAt: ref(Date.now()),
  })),
  useQueryClient: vi.fn(() => ({
    invalidateQueries: vi.fn(),
  })),
}))

vi.mock('../../composables/use-transaction-platforms', () => ({
  useTransactionPlatforms: () => ({ availablePlatforms: ref([]), isPending: ref(false) }),
}))

vi.mock('../../services/api', () => ({
  diversificationService: {
    getAvailableEtfs: vi.fn(),
    calculate: vi.fn(),
    getConfig: vi.fn().mockResolvedValue(null),
    saveConfig: vi.fn().mockResolvedValue(null),
  },
  instrumentsService: {
    getAll: vi.fn(),
    refreshPrices: vi.fn().mockResolvedValue({ status: 'ok' }),
  },
}))

vi.mock('@vueuse/core', async importOriginal => ({
  ...(await importOriginal<typeof import('@vueuse/core')>()),
  useDebounceFn: vi.fn((fn: () => void) => fn),
  useLocalStorage: vi.fn(<T>(_key: string, defaultValue: T) => ref(defaultValue)),
  useNow: vi.fn(() => ({ value: new Date() })),
}))

vi.mock('../../utils/formatters', () => ({
  formatRelativeTime: vi.fn(() => 'just now'),
  formatTer: vi.fn((value: number | null) => (value === null ? '-' : `${value.toFixed(2)}%`)),
  formatReturn: vi.fn((value: number | null) =>
    value === null ? '-' : `${(value * 100).toFixed(2)}%`
  ),
  formatCurrencyWithSymbol: vi.fn((value?: number | null) => `€${(value ?? 0).toFixed(2)}`),
  formatPercentage: vi.fn((value: number) => `${value.toFixed(2)}%`),
}))

describe('DiversificationCalculator', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
  })

  describe('rendering', () => {
    it('should render title', () => {
      const wrapper = mount(DiversificationCalculator)
      expect(wrapper.text()).toContain('Diversification')
    })

    it('should render AllocationTable component', async () => {
      const wrapper = mount(DiversificationCalculator)
      await flushPromises()
      expect(wrapper.findComponent({ name: 'AllocationTable' }).exists()).toBe(true)
    })

    it('should show last updated text when data is available', () => {
      const wrapper = mount(DiversificationCalculator)
      expect(wrapper.find('.last-updated').exists()).toBe(true)
    })
  })

  describe('loading state', () => {
    it('should not show spinner when not loading ETFs', async () => {
      const wrapper = mount(DiversificationCalculator)
      await flushPromises()
      expect(wrapper.find('.spinner-border').exists()).toBe(false)
    })
  })

  describe('error handling', () => {
    it('should not show error alert when no error', () => {
      const wrapper = mount(DiversificationCalculator)
      expect(wrapper.find('.alert-danger').exists()).toBe(false)
    })
  })

  describe('results display', () => {
    it('should not show results section when no result', () => {
      const wrapper = mount(DiversificationCalculator)
      expect(wrapper.find('.results-section').exists()).toBe(false)
    })
  })

  describe('allocation operations', () => {
    it('should have allocation table for ETF selection', async () => {
      const wrapper = mount(DiversificationCalculator)
      await flushPromises()
      expect(wrapper.findComponent({ name: 'AllocationTable' }).exists()).toBe(true)
    })
  })

  it('passes all selected platforms to instrumentsService when loading from portfolio', async () => {
    const { instrumentsService, diversificationService } = await import('../../services/api')

    vi.mocked(instrumentsService.getAll).mockResolvedValue({
      instruments: [
        {
          id: 1,
          symbol: 'VWCE',
          name: 'Vanguard FTSE All-World',
          platforms: ['LHV', 'SWEDBANK'],
          currentValue: 500,
        } as unknown as InstrumentDto,
      ],
      portfolioXirr: null,
    })
    vi.mocked(diversificationService.getConfig).mockResolvedValue({
      allocations: [{ instrumentId: 1, value: 100 }],
      inputMode: 'percentage',
      selectedPlatforms: ['LHV', 'SWEDBANK'],
    })

    const wrapper = mount(DiversificationCalculator)
    await flushPromises()

    const loadBtn = wrapper.find('[aria-label="Load from Portfolio"]')
    await loadBtn.trigger('click')
    await flushPromises()

    expect(instrumentsService.getAll).toHaveBeenCalledWith(['LHV', 'SWEDBANK'])
  })

  const emptyResult = () => ({
    weightedTer: 0,
    weightedAnnualReturn: 0,
    totalUniqueHoldings: 0,
    holdings: [],
    sectors: [],
    industries: [],
    countries: [],
    concentration: { top10Percentage: 0, largestPosition: null },
  })

  const withoutPanel = { global: { stubs: { BreakdownPanel: true } } }

  const benchmarkCalls = async () => {
    const { diversificationService } = await import('../../services/api')
    return vi
      .mocked(diversificationService.calculate)
      .mock.calls.filter(([a]) => a.length === 1 && a[0].instrumentId === 1)
  }

  it('fetches the benchmark once with a single 100 percent allocation and not again on edits', async () => {
    const { diversificationService } = await import('../../services/api')
    vi.mocked(diversificationService.calculate).mockResolvedValue(emptyResult())
    vi.mocked(diversificationService.getConfig).mockResolvedValue({
      allocations: [{ instrumentId: 2, value: 100 }],
      inputMode: 'percentage',
    })

    const wrapper = mount(DiversificationCalculator, withoutPanel)
    await flushPromises()
    wrapper
      .findComponent({ name: 'AllocationTable' })
      .vm.$emit('update:allocation', 0, { instrumentId: 2, value: 80 })
    await flushPromises()

    expect(await benchmarkCalls()).toEqual([[[{ instrumentId: 1, percentage: 100 }]]])
  })

  it('hides the comparison when the allocation is only the benchmark fund', async () => {
    const { diversificationService } = await import('../../services/api')
    vi.mocked(diversificationService.calculate).mockResolvedValue(emptyResult())
    vi.mocked(diversificationService.getConfig).mockResolvedValue({
      allocations: [{ instrumentId: 1, value: 100 }],
      inputMode: 'percentage',
    })

    const wrapper = mount(DiversificationCalculator, withoutPanel)
    await flushPromises()

    expect(wrapper.findComponent({ name: 'BreakdownPanel' }).props('benchmark')).toBeNull()
  })

  it('passes the active share to the stats once the benchmark is loaded', async () => {
    const { diversificationService } = await import('../../services/api')
    vi.mocked(diversificationService.calculate).mockImplementation(allocations =>
      Promise.resolve({
        ...emptyResult(),
        holdings: [
          {
            name: 'NVIDIA',
            ticker: null,
            percentage: allocations[0].instrumentId === 1 ? 40 : 60,
            inEtfs: '',
          },
          {
            name: 'Apple',
            ticker: null,
            percentage: allocations[0].instrumentId === 1 ? 60 : 40,
            inEtfs: '',
          },
        ],
      })
    )
    vi.mocked(diversificationService.getConfig).mockResolvedValue({
      allocations: [{ instrumentId: 2, value: 100 }],
      inputMode: 'percentage',
    })

    const wrapper = mount(DiversificationCalculator, withoutPanel)
    await flushPromises()

    expect(wrapper.findComponent({ name: 'DiversificationStats' }).props('activeShare')).toBe(20)
  })

  describe('the value of a changed row', () => {
    const worth = (first: number, second: number): InstrumentsResponse => ({
      instruments: [
        createInstrumentDto({ id: 1, currentValue: first }),
        createInstrumentDto({ id: 2, currentValue: second }),
      ],
      portfolioXirr: null,
    })

    const setup = async () => {
      const { instrumentsService, diversificationService } = await import('../../services/api')
      vi.mocked(diversificationService.getConfig).mockResolvedValue({
        allocations: [{ instrumentId: 1, value: 100 }],
        inputMode: 'percentage',
        selectedPlatforms: ['LHV'],
      })
      vi.mocked(instrumentsService.getAll).mockResolvedValue(worth(700, 20))
      const wrapper = mount(DiversificationCalculator, withoutPanel)
      await flushPromises()
      const rows = () => wrapper.findComponent({ name: 'AllocationTable' }).props('allocations')
      return { wrapper, rows, instrumentsService }
    }

    afterEach(() => vi.useRealTimers())

    it('is that of the fund picked in it', async () => {
      const { wrapper, rows } = await setup()

      await wrapper.find('tbody select').setValue('2')

      expect(rows()).toEqual([{ instrumentId: 2, value: 100, currentValue: 20 }])
    })

    it('is the loaded one again once the fund is changed back', async () => {
      const { wrapper, rows, instrumentsService } = await setup()
      vi.mocked(instrumentsService.getAll).mockResolvedValue(worth(900, 0))
      await wrapper.find('[aria-label="Load from Portfolio"]').trigger('click')
      await flushPromises()

      await wrapper.find('tbody select').setValue('2')
      await wrapper.find('tbody select').setValue('1')

      expect(rows()).toEqual([{ instrumentId: 1, value: 100, currentValue: 900 }])
    })

    it('stays when only the percentage changes', async () => {
      const { wrapper, rows, instrumentsService } = await setup()
      vi.mocked(instrumentsService.getAll).mockResolvedValue(worth(0, 0))
      await wrapper.find('[aria-label="Load from Portfolio"]').trigger('click')
      await flushPromises()

      await wrapper.find('tbody input').setValue('80')

      expect(rows()).toEqual([{ instrumentId: 1, value: 80, currentValue: 700 }])
    })

    it('stays when prices fail to refresh after Load found no funds', async () => {
      const { wrapper, rows, instrumentsService } = await setup()
      vi.mocked(instrumentsService.getAll).mockResolvedValue(worth(0, 0))
      await wrapper.find('[aria-label="Load from Portfolio"]').trigger('click')
      await flushPromises()
      vi.mocked(instrumentsService.getAll).mockRejectedValue(new Error('Päring aegus'))
      vi.useFakeTimers()

      await wrapper.find('.last-updated').trigger('click')
      await vi.advanceTimersByTimeAsync(3000)

      expect(rows()).toEqual([{ instrumentId: 1, value: 100, currentValue: 700 }])
    })
  })

  it('shows no statistics after Clear when their answer arrives late', async () => {
    const { diversificationService } = await import('../../services/api')
    vi.mocked(diversificationService.getConfig).mockResolvedValue({
      allocations: [{ instrumentId: 1, value: 100 }],
      inputMode: 'percentage',
    })
    let answer: (response: ReturnType<typeof emptyResult>) => void = () => {}
    vi.mocked(diversificationService.calculate).mockReturnValue(
      new Promise(resolve => {
        answer = resolve
      })
    )
    const wrapper = mount(DiversificationCalculator, withoutPanel)
    await flushPromises()

    wrapper.findComponent({ name: 'AllocationTable' }).vm.$emit('clear')
    answer(emptyResult())
    await flushPromises()

    expect([
      wrapper.find('.results-section').exists(),
      wrapper.find('.spinner-border').exists(),
    ]).toEqual([false, false])
  })

  describe('while the portfolio loads', () => {
    const onLhv = createInstrumentDto({ id: 1, platforms: ['LHV'], currentValue: 100 })
    const onLightyear = createInstrumentDto({ id: 2, platforms: ['LIGHTYEAR'], currentValue: 300 })
    const onSwedbank = createInstrumentDto({ id: 1, platforms: ['SWEDBANK'], currentValue: 900 })

    const holdings = (platforms: string[] = []): InstrumentsResponse => ({
      instruments: [onLhv, onLightyear, onSwedbank].filter(
        i => platforms.length === 0 || i.platforms?.some(p => platforms.includes(p))
      ),
      portfolioXirr: null,
    })

    const startLoad = async () => {
      const { instrumentsService, diversificationService } = await import('../../services/api')
      vi.mocked(diversificationService.getConfig).mockResolvedValue({
        allocations: [{ instrumentId: 1, value: 100 }],
        inputMode: 'percentage',
        selectedPlatforms: ['LHV'],
      })
      vi.mocked(instrumentsService.getAll).mockImplementation(async platforms =>
        holdings(platforms)
      )
      const wrapper = mount(DiversificationCalculator, withoutPanel)
      await flushPromises()
      const table = wrapper.findComponent({ name: 'AllocationTable' })
      const waiting: { answer: () => void; fail: () => void }[] = []
      vi.mocked(instrumentsService.getAll).mockImplementation(
        platforms =>
          new Promise((resolve, reject) => {
            waiting.push({
              answer: () => resolve(holdings(platforms)),
              fail: () => reject(new Error('Päring aegus')),
            })
          })
      )
      const answerNext = async () => {
        waiting.shift()?.answer()
        await flushPromises()
      }
      const answerAll = async () => {
        while (waiting.length > 0) await answerNext()
      }
      const failNext = async () => {
        waiting.shift()?.fail()
        await flushPromises()
      }
      table.vm.$emit('loadPortfolio')
      return { wrapper, table, answerNext, answerAll, failNext }
    }

    it('fills the table for the platforms ticked last', async () => {
      const { table, answerAll } = await startLoad()
      table.vm.$emit('togglePlatform', 'LIGHTYEAR')

      await answerAll()

      expect(table.props('allocations')).toEqual([
        { instrumentId: 1, value: 25, currentValue: 100 },
        { instrumentId: 2, value: 75, currentValue: 300 },
      ])
    })

    it('stays busy until the platforms ticked last are answered', async () => {
      const { table, answerNext } = await startLoad()
      table.vm.$emit('togglePlatform', 'LIGHTYEAR')

      await answerNext()

      expect(table.props('isLoadingPortfolio')).toBe(true)
    })

    it('keeps the table empty when it is cleared', async () => {
      const { table, answerAll } = await startLoad()
      table.vm.$emit('clear')

      await answerAll()

      expect(table.props('allocations')).toEqual([{ instrumentId: 0, value: 0 }])
    })

    it('shows an error when the load fails', async () => {
      const { wrapper, failNext } = await startLoad()

      await failNext()

      expect(wrapper.text()).toContain('Päring aegus')
    })

    it('shows no error when the load fails after the table is cleared', async () => {
      const { wrapper, table, failNext } = await startLoad()
      table.vm.$emit('clear')

      await failNext()

      expect(wrapper.text()).not.toContain('Päring aegus')
    })

    it('keeps the imported table', async () => {
      const { wrapper, table, answerAll } = await startLoad()
      table.vm.$emit('import')
      await vi.dynamicImportSettled()
      wrapper.findComponent({ name: 'ConfigDialog' }).vm.$emit('import', {
        allocations: [{ instrumentId: 2, value: 40 }],
        inputMode: 'percentage',
        selectedPlatforms: ['LIGHTYEAR'],
      })

      await answerAll()

      expect(table.props('allocations')).toEqual([
        { instrumentId: 2, value: 40, currentValue: 300 },
      ])
    })
  })
})
