import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import type { AnnualWindowsDto, XirrWindowsDto } from '../../models/generated/domain-models'
import { portfolioSummaryService } from '../../services/api'
import { deferred } from '../../tests/test-utils'
import AnnualWindowsModal from './annual-windows-modal.vue'
import XirrWindowsModal from './xirr-windows-modal.vue'

vi.mock('../../services/api')

enableAutoUnmount(afterEach)

const windowsOf = (period: string): XirrWindowsDto & AnnualWindowsDto => ({
  windows: [{ period, fromDate: null, xirr: 0.1, annualReturn: 0.1 }],
})

describe.each([
  ['XirrWindowsModal', XirrWindowsModal, 'getXirrWindows', 'xirr', 'Failed to load XIRR windows'],
  [
    'AnnualWindowsModal',
    AnnualWindowsModal,
    'getAnnualWindows',
    'annualReturn',
    'Failed to load annual windows',
  ],
] as const)('%s', (_name, modal, method, field, failure) => {
  const changePlatforms = async () => {
    const older = deferred<XirrWindowsDto & AnnualWindowsDto>()
    const newest = deferred<XirrWindowsDto & AnnualWindowsDto>()
    vi.mocked(portfolioSummaryService[method])
      .mockReturnValueOnce(older.promise)
      .mockReturnValueOnce(newest.promise)
    const wrapper = mount(modal, { props: { open: true, platforms: ['TREZOR'] } })
    await wrapper.setProps({ platforms: ['LHV'] })
    return { older, newest, wrapper }
  }

  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('shows the signed return of every window and a dash where there is none', async () => {
    const empty = { fromDate: null, xirr: null, annualReturn: null }
    vi.mocked(portfolioSummaryService[method]).mockResolvedValue({
      windows: [
        { ...empty, period: '1a õun', [field]: 0.1234 },
        { ...empty, period: '3a ploom', [field]: -0.05 },
        { ...empty, period: '5a pirn' },
      ],
    })
    const wrapper = mount(modal, { props: { open: true } })
    await flushPromises()

    const returns = wrapper.findAll('tbody td:nth-child(2)').map(cell => cell.text())

    expect(returns).toEqual(['+12.34%', '-5.00%', '—'])
  })

  it('keeps the newest platforms returns when an older answer arrives last', async () => {
    const { older, newest, wrapper } = await changePlatforms()
    newest.resolve(windowsOf('3a õun'))
    await flushPromises()

    older.resolve(windowsOf('5a ploom'))
    await flushPromises()

    expect(wrapper.find('tbody td').text()).toBe('3a õun')
  })

  it('keeps the newest platforms returns when an older load fails last', async () => {
    const { older, newest, wrapper } = await changePlatforms()
    newest.resolve(windowsOf('3a õun'))
    await flushPromises()

    older.reject(new Error('Päring aegus'))
    await flushPromises()

    expect(wrapper.find('tbody').exists()).toBe(true)
  })

  it('keeps loading until the newest answer arrives', async () => {
    const { older, wrapper } = await changePlatforms()

    older.resolve(windowsOf('5a ploom'))
    await flushPromises()

    expect(wrapper.find('tbody').exists()).toBe(false)
  })

  it('asks only for the ticked platforms', async () => {
    await changePlatforms()

    expect(vi.mocked(portfolioSummaryService[method]).mock.calls).toEqual([[['TREZOR']], [['LHV']]])
  })

  it('asks no second time when the same platforms come in another order', async () => {
    vi.mocked(portfolioSummaryService[method]).mockResolvedValue(windowsOf('3a õun'))
    const wrapper = mount(modal, { props: { open: true, platforms: ['TREZOR', 'LHV'] } })

    await wrapper.setProps({ platforms: ['LHV', 'TREZOR'] })

    expect(portfolioSummaryService[method]).toHaveBeenCalledOnce()
  })

  it('shows the error of the newest load', async () => {
    const { newest, wrapper } = await changePlatforms()

    newest.reject(new Error('Päring aegus'))
    await flushPromises()

    expect(wrapper.find('.modal-body').text()).toBe('Päring aegus')
  })

  it('says that the returns failed to load when the error has no text', async () => {
    const { newest, wrapper } = await changePlatforms()

    newest.reject(new Error(''))
    await flushPromises()

    expect(wrapper.find('.modal-body').text()).toBe(failure)
  })

  const reopen = async (wrapper: VueWrapper) => {
    await wrapper.setProps({ open: false })
    await wrapper.setProps({ open: true })
  }

  it('shows the returns when reopened after a failed load', async () => {
    vi.mocked(portfolioSummaryService[method])
      .mockRejectedValueOnce(new Error('Päring aegus'))
      .mockResolvedValueOnce(windowsOf('3a õun'))
    const wrapper = mount(modal, { props: { open: true } })
    await flushPromises()

    await reopen(wrapper)
    await flushPromises()

    expect(wrapper.find('tbody td').text()).toBe('3a õun')
  })

  it('shows the second answer when reopened while the first load hangs', async () => {
    vi.mocked(portfolioSummaryService[method])
      .mockReturnValueOnce(new Promise<never>(() => {}))
      .mockResolvedValueOnce(windowsOf('3a õun'))
    const wrapper = mount(modal, { props: { open: true } })

    await reopen(wrapper)
    await flushPromises()

    expect(wrapper.find('tbody td').text()).toBe('3a õun')
  })

  it('keeps the second answer when reopened and the first one arrives later', async () => {
    const first = deferred<XirrWindowsDto & AnnualWindowsDto>()
    vi.mocked(portfolioSummaryService[method])
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce(windowsOf('3a õun'))
    const wrapper = mount(modal, { props: { open: true } })
    await reopen(wrapper)
    await flushPromises()

    first.resolve(windowsOf('5a ploom'))
    await flushPromises()

    expect(wrapper.find('tbody td').text()).toBe('3a õun')
  })

  it('shows the first answer when reopened before it arrives', async () => {
    const first = deferred<XirrWindowsDto & AnnualWindowsDto>()
    vi.mocked(portfolioSummaryService[method])
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(new Promise<never>(() => {}))
    const wrapper = mount(modal, { props: { open: true, platforms: ['TREZOR', 'LHV'] } })
    await wrapper.setProps({ open: false, platforms: ['LHV', 'TREZOR'] })

    await wrapper.setProps({ open: true })
    first.resolve(windowsOf('3a õun'))
    await flushPromises()

    expect(wrapper.find('tbody td').text()).toBe('3a õun')
  })
})
