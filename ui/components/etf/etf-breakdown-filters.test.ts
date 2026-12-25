import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { config, enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import EtfBreakdown from './etf-breakdown.vue'
import EtfBreakdownStats from './etf-breakdown-stats.vue'
import EtfBreakdownTable from './etf-breakdown-table.vue'
import { writeLocal } from '../../composables/use-setting'
import {
  SettingName,
  type EtfHoldingBreakdownDto,
  type InstrumentsResponse,
} from '../../models/generated/domain-models'
import { etfBreakdownService, instrumentsService, preferencesService } from '../../services/api'
import { createInstrumentDto } from '../../tests/fixtures'
import { deferred } from '../../tests/test-utils'

vi.mock('../../services/api')

const holding: EtfHoldingBreakdownDto = {
  holdingUuid: 'uuid-1',
  holdingTicker: 'AAPL',
  holdingName: 'Apple Inc.',
  percentageOfTotal: 25,
  totalValueEur: 10000,
  holdingSector: 'Technology',
  holdingIndustry: 'Technology Hardware, Storage & Peripherals',
  holdingCountryCode: 'US',
  holdingCountryName: 'United States',
  inEtfs: 'IUSQ:GER:EUR,VWCE:XETRA',
  numEtfs: 2,
  platforms: 'LHV,LIGHTYEAR',
}

const instrument = createInstrumentDto({ symbol: 'VWCE:XETRA', platforms: ['LIGHTYEAR'] })

enableAutoUnmount(afterEach)

describe('etf-breakdown filters', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    localStorage.clear()
    config.global.plugins = [[VueQueryPlugin, { queryClient: new QueryClient() }]]
    vi.mocked(instrumentsService.getAll).mockResolvedValue({
      instruments: [instrument],
      portfolioXirr: null,
    })
    vi.mocked(etfBreakdownService.getBenchmark).mockResolvedValue([])
    vi.mocked(etfBreakdownService.getBreakdown).mockResolvedValue([holding])
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows a page left moments ago without asking again', async () => {
    writeLocal(SettingName.BENCHMARK_COMPARE, true)
    const earlier = mount(EtfBreakdown)
    await vi.advanceTimersByTimeAsync(1000)
    earlier.unmount()
    vi.clearAllMocks()

    const wrapper = mount(EtfBreakdown)
    await flushPromises()

    expect([
      wrapper.getComponent(EtfBreakdownTable).props('holdings'),
      vi.mocked(etfBreakdownService.getBreakdown).mock.calls.length,
      vi.mocked(etfBreakdownService.getBenchmark).mock.calls.length,
      vi.mocked(instrumentsService.getAll).mock.calls.length,
    ]).toEqual([[holding], 0, 0, 0])
  })

  it('asks again on a visit more than five minutes later', async () => {
    const earlier = mount(EtfBreakdown)
    await vi.advanceTimersByTimeAsync(1000)
    earlier.unmount()
    await vi.advanceTimersByTimeAsync(300_000)
    vi.clearAllMocks()

    mount(EtfBreakdown)
    await flushPromises()

    expect([
      vi.mocked(etfBreakdownService.getBreakdown).mock.calls.length,
      vi.mocked(instrumentsService.getAll).mock.calls.length,
    ]).toEqual([1, 1])
  })

  it('does not load again once the funds are known', async () => {
    mount(EtfBreakdown)
    await vi.advanceTimersByTimeAsync(1000)

    expect(vi.mocked(etfBreakdownService.getBreakdown).mock.calls).toEqual([[undefined, undefined]])
  })

  it('asks for the instruments once and without waiting for the holdings', async () => {
    vi.mocked(etfBreakdownService.getBreakdown).mockReturnValue(new Promise(() => {}))

    mount(EtfBreakdown)
    await flushPromises()

    expect(vi.mocked(instrumentsService.getAll).mock.calls).toEqual([[undefined]])
  })

  it('names every fund when only some platforms are ticked', async () => {
    localStorage.setItem('portfolio_etf_breakdown_platforms', '["LHV"]')
    const ticked = deferred<InstrumentsResponse>()
    const answers = new Map([['LHV', ticked.promise]])
    vi.mocked(instrumentsService.getAll).mockImplementation(
      async platforms =>
        answers.get(String(platforms)) ?? {
          instruments: [{ ...instrument, name: 'Õunafond' }],
          portfolioXirr: null,
        }
    )
    const wrapper = mount(EtfBreakdown)
    await flushPromises()
    await wrapper.find('.dropdown-toggle').trigger('click')

    ticked.resolve({ instruments: [], portfolioXirr: null })
    await flushPromises()

    expect(wrapper.findAll('.etf-btn')[1].attributes('title')).toBe('Õunafond')
  })

  it('asks for the whole list as well when only some platforms are ticked', async () => {
    localStorage.setItem('portfolio_etf_breakdown_platforms', '["LHV"]')

    mount(EtfBreakdown)
    await vi.advanceTimersByTimeAsync(1000)

    expect(vi.mocked(etfBreakdownService.getBreakdown).mock.calls).toEqual([
      [undefined, ['LHV']],
      [undefined, undefined],
    ])
  })

  it('keeps offering every fund after one is unticked', async () => {
    const wrapper = mount(EtfBreakdown)
    await flushPromises()
    await wrapper.find('.dropdown-toggle').trigger('click')
    const funds = () => wrapper.findAll('.etf-btn').slice(0, -1)
    const offered = () => funds().map(button => button.text())
    const before = offered()
    vi.mocked(etfBreakdownService.getBreakdown).mockResolvedValue([
      { ...holding, inEtfs: 'VWCE:XETRA' },
    ])

    await funds()[0].trigger('click')
    await vi.advanceTimersByTimeAsync(1000)

    expect(offered()).toEqual(before)
  })

  it('saves the funds left after one is unticked', async () => {
    const wrapper = mount(EtfBreakdown)
    await flushPromises()

    await wrapper.find('.dropdown-toggle').trigger('click')
    await wrapper.find('.etf-btn').trigger('click')
    await flushPromises()

    expect(vi.mocked(preferencesService.saveSetting).mock.calls).toEqual([
      [SettingName.ETF_FUNDS, ['VWCE:XETRA']],
    ])
  })

  it('loads the holdings of the funds left after one is unticked', async () => {
    const wrapper = mount(EtfBreakdown)
    await vi.advanceTimersByTimeAsync(1000)

    await wrapper.find('.dropdown-toggle').trigger('click')
    await wrapper.find('.etf-btn').trigger('click')
    await vi.advanceTimersByTimeAsync(1000)

    expect(etfBreakdownService.getBreakdown).toHaveBeenLastCalledWith(['VWCE:XETRA'], undefined)
  })

  it('loads only the ticked fund when this browser does not know a new one yet', async () => {
    localStorage.setItem('portfolio_selected_etfs', '["IUSQ:GER:EUR"]')
    localStorage.setItem('portfolio_selected_etfs_available', '["IUSQ:GER:EUR"]')
    localStorage.setItem('portfolio_etf_breakdown_platforms_available', '["LHV","LIGHTYEAR"]')

    mount(EtfBreakdown)
    await vi.advanceTimersByTimeAsync(1000)

    expect(etfBreakdownService.getBreakdown).toHaveBeenLastCalledWith(['IUSQ:GER:EUR'], undefined)
  })

  it('loads only the ticked platform when this browser does not know a new one yet', async () => {
    localStorage.setItem('portfolio_etf_breakdown_platforms', '["LHV"]')
    localStorage.setItem('portfolio_etf_breakdown_platforms_available', '["LHV"]')
    localStorage.setItem('portfolio_selected_etfs_available', '["IUSQ:GER:EUR","VWCE:XETRA"]')

    mount(EtfBreakdown)
    await vi.advanceTimersByTimeAsync(1000)

    expect(etfBreakdownService.getBreakdown).toHaveBeenLastCalledWith(undefined, ['LHV'])
  })

  describe('when everything is ticked and fails to load', () => {
    const failure = new Error('Päring aegus')

    const setup = async (button: string) => {
      localStorage.setItem('portfolio_selected_etfs', '["VWCE:XETRA"]')
      localStorage.setItem('portfolio_etf_breakdown_platforms', '["LIGHTYEAR"]')
      vi.mocked(instrumentsService.getAll).mockResolvedValue({
        instruments: [{ ...instrument, currentValue: 1000, ter: 0.2 }],
        portfolioXirr: null,
      })
      const wrapper = mount(EtfBreakdown, { global: { stubs: { EtfBreakdownChart: true } } })
      await vi.advanceTimersByTimeAsync(1000)
      await wrapper.find('.dropdown-toggle').trigger('click')
      const press = async () => {
        await wrapper.find(button).trigger('click')
        await vi.advanceTimersByTimeAsync(1000)
      }
      return { wrapper, press }
    }

    it.each([
      ['funds', '.etf-btn-ghost'],
      ['platforms', '.platform-btn-ghost'],
    ])('loads the holdings again once all %s are unticked', async (_, button) => {
      const { wrapper, press } = await setup(button)
      const table = wrapper.getComponent(EtfBreakdownTable)
      vi.mocked(etfBreakdownService.getBreakdown).mockRejectedValueOnce(failure)
      await press()
      const failed = table.props('isError')

      await press()

      expect([failed, table.props('isError'), table.props('holdings')]).toEqual([
        true,
        false,
        [holding],
      ])
    })

    it('loads the fund costs again once all platforms are unticked', async () => {
      const { wrapper, press } = await setup('.platform-btn-ghost')
      const costs = () => wrapper.getComponent(EtfBreakdownStats).props('weightedTer')
      await vi.advanceTimersByTimeAsync(300_000)
      vi.mocked(instrumentsService.getAll).mockRejectedValueOnce(failure)
      await press()
      const failed = costs()

      await press()

      expect([failed, costs()]).toEqual([null, 0.2])
    })
  })

  describe('when the filter changes before its answer arrives', () => {
    const apple = { ...holding, holdingName: 'Õun AS', inEtfs: 'VWCE:XETRA' }
    const plum = { ...holding, holdingName: 'Ploom AS', inEtfs: 'IUSQ:GER:EUR' }

    const pick = async (fund: string) => {
      writeLocal(SettingName.ETF_FUNDS, [fund])
      await vi.advanceTimersByTimeAsync(1000)
    }

    const setup = async (stored: string) => {
      localStorage.setItem('portfolio_selected_etfs', stored)
      const older = deferred<EtfHoldingBreakdownDto[]>()
      const newest = deferred<EtfHoldingBreakdownDto[]>()
      const answers = new Map([
        ['IUSQ:GER:EUR', older.promise],
        ['VWCE:XETRA', newest.promise],
      ])
      vi.mocked(etfBreakdownService.getBreakdown).mockImplementation(
        async funds => answers.get(String(funds)) ?? [apple, plum]
      )
      const wrapper = mount(EtfBreakdown, { global: { stubs: { EtfBreakdownChart: true } } })
      await flushPromises()
      await pick('IUSQ:GER:EUR')
      await pick('VWCE:XETRA')
      return { older, newest, wrapper, table: wrapper.getComponent(EtfBreakdownTable) }
    }

    it.each([
      ['the first load', '["IUSQ:GER:EUR"]'],
      ['a later load', '[]'],
    ])('keeps the newest holdings when the answer to %s arrives last', async (_, stored) => {
      const { older, newest, table } = await setup(stored)
      newest.resolve([apple])
      await flushPromises()

      older.resolve([plum])
      await flushPromises()

      expect(table.props('holdings')).toEqual([apple])
    })

    it('keeps the newest holdings when an older load fails last', async () => {
      const { older, newest, table } = await setup('[]')
      newest.resolve([apple])
      await flushPromises()

      older.reject(new Error('Päring aegus'))
      await flushPromises()

      expect([table.props('holdings'), table.props('isError')]).toEqual([[apple], false])
    })

    it('shows an error and no totals when the newest load fails', async () => {
      const { newest, wrapper, table } = await setup('[]')

      newest.reject(new Error('Päring aegus'))
      await flushPromises()

      expect([
        table.props('isError'),
        table.props('isLoading'),
        wrapper.findComponent(EtfBreakdownStats).exists(),
      ]).toEqual([true, false, false])
    })

    it('offers every fund after a filtered first load when the newest load fails', async () => {
      const { older, newest, wrapper } = await setup('["IUSQ:GER:EUR"]')
      newest.reject(new Error('Päring aegus'))
      await flushPromises()
      older.resolve([plum])
      await flushPromises()

      await wrapper.find('.dropdown-toggle').trigger('click')

      expect(wrapper.findAll('.etf-btn:not(.etf-btn-ghost)').map(button => button.text())).toEqual([
        'IUSQ',
        'VWCE',
      ])
    })

    it('keeps loading until the newest answer arrives', async () => {
      const { older, table } = await setup('[]')

      older.resolve([plum])
      await flushPromises()

      expect(table.props('isLoading')).toBe(true)
    })
  })

  describe('when the platforms change', () => {
    const costing = (ter: number) => ({
      instruments: [{ ...instrument, currentValue: 1000, ter }],
      portfolioXirr: null,
    })

    const setup = async (newest: Promise<ReturnType<typeof costing>>) => {
      localStorage.setItem('portfolio_etf_breakdown_platforms', '["LIGHTYEAR"]')
      const older = deferred<ReturnType<typeof costing>>()
      const answers = new Map([
        ['LIGHTYEAR', older.promise],
        ['LHV', newest],
      ])
      vi.mocked(instrumentsService.getAll).mockImplementation(
        async platforms => answers.get(String(platforms)) ?? costing(0.5)
      )
      const wrapper = mount(EtfBreakdown)
      await flushPromises()
      return { older, stats: wrapper.getComponent(EtfBreakdownStats) }
    }

    it('keeps the newest fund costs when an older answer arrives last', async () => {
      const { older, stats } = await setup(Promise.resolve(costing(0.2)))
      writeLocal(SettingName.ETF_PLATFORMS, ['LHV'])
      await flushPromises()

      older.resolve(costing(0.9))
      await flushPromises()

      expect(stats.props('weightedTer')).toBe(0.2)
    })

    it('names every fund but keeps the newest costs when the first answer arrives last', async () => {
      const everyone = deferred<ReturnType<typeof costing>>()
      const answers = new Map([['LHV', costing(0.2)]])
      vi.mocked(instrumentsService.getAll).mockImplementation(
        async platforms => answers.get(String(platforms)) ?? everyone.promise
      )
      const wrapper = mount(EtfBreakdown)
      await flushPromises()
      writeLocal(SettingName.ETF_PLATFORMS, ['LHV'])
      await flushPromises()
      await wrapper.find('.dropdown-toggle').trigger('click')

      everyone.resolve(costing(0.9))
      await flushPromises()

      expect([
        wrapper.findAll('.etf-btn')[1].attributes('title'),
        wrapper.getComponent(EtfBreakdownStats).props('weightedTer'),
      ]).toEqual([instrument.name, 0.2])
    })

    it('shows the fund costs when only the first request of a later visit fails', async () => {
      vi.mocked(instrumentsService.getAll).mockResolvedValue(costing(0.2))
      const earlier = mount(EtfBreakdown)
      await flushPromises()
      earlier.unmount()
      vi.mocked(instrumentsService.getAll).mockRejectedValueOnce(new Error('Päring aegus'))

      const wrapper = mount(EtfBreakdown)
      await flushPromises()

      expect(wrapper.getComponent(EtfBreakdownStats).props('weightedTer')).toBe(0.2)
    })

    it('shows no fund costs when they fail to load', async () => {
      const failing = deferred<ReturnType<typeof costing>>()
      const { older, stats } = await setup(failing.promise)
      older.resolve(costing(0.9))
      await flushPromises()
      const before = stats.props('weightedTer')

      writeLocal(SettingName.ETF_PLATFORMS, ['LHV'])
      failing.reject(new Error('Päring aegus'))
      await flushPromises()

      expect([before, stats.props('weightedTer')]).toEqual([0.9, null])
    })

    it('shows the fund costs of a running retry after a fund is unticked', async () => {
      const retry = deferred<ReturnType<typeof costing>>()
      const { older, stats } = await setup(retry.promise)
      older.reject(new Error('Päring aegus'))
      await flushPromises()
      writeLocal(SettingName.ETF_PLATFORMS, ['LHV'])
      await flushPromises()
      vi.mocked(instrumentsService.getAll).mockRejectedValue(new Error('Päring aegus'))
      writeLocal(SettingName.ETF_FUNDS, ['VWCE:XETRA'])
      await flushPromises()

      retry.resolve(costing(0.2))
      await flushPromises()

      expect(stats.props('weightedTer')).toBe(0.2)
    })
  })
})
