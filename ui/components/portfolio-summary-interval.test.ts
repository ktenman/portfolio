import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ref } from 'vue'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import PortfolioSummary from './portfolio-summary.vue'
import SegmentedSwitch from './shared/segmented-switch.vue'
import SkeletonLoader from './shared/skeleton-loader.vue'
import { portfolioSummaryService, transactionsService } from '../services/api'
import { toasts } from '../composables/use-toast'
import { STORAGE_KEYS } from '../constants'
import { deferred } from '../tests/test-utils'
import { SERIES_RESPONSE, TODAY_SUMMARY } from '../tests/visual/summary-fixture'
import type { PortfolioSummaryDto } from '../models/generated/domain-models'

const scroll = vi.hoisted(() => ({
  load: (): Promise<void> | void => undefined,
  canLoadMore: (): boolean => true,
}))

vi.mock('../services/api')
vi.mock('../composables/use-confirm', () => ({ useConfirm: () => ({ confirm: vi.fn() }) }))
vi.mock('@vueuse/core', async importOriginal => ({
  ...(await importOriginal<typeof import('@vueuse/core')>()),
  useInfiniteScroll: (
    _target: unknown,
    load: () => Promise<void>,
    options: { canLoadMore: () => boolean }
  ) => {
    const isLoading = ref(false)
    scroll.load = async () => {
      isLoading.value = true
      await load()
      isLoading.value = false
    }
    scroll.canLoadMore = options.canLoadMore
    return { isLoading }
  },
}))

enableAutoUnmount(afterEach)

const PLATFORMS = ['LHV', 'TRADING212']
const LOAD_FAILED = 'Could not load the monthly history. Press Monthly to try again.'
const LATEST_WEEK = 'Week 1 · 29 Dec 2025 – 4 Jan 2026 · to 31 Dec 2025'

const historicalPage = (totalPages: number) => ({
  content: SERIES_RESPONSE,
  totalElements: SERIES_RESPONSE.length,
  totalPages,
  size: 30,
  number: 0,
})

const history = vi.fn<() => Promise<PortfolioSummaryDto[]>>()

const createQueryClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0 } } })

const mountPage = (queryClient = createQueryClient()) =>
  mount(PortfolioSummary, {
    attachTo: document.body,
    global: {
      plugins: [[VueQueryPlugin, { queryClient }]],
      stubs: { PortfolioChart: { template: '<div />' } },
    },
  })

type Wrapper = ReturnType<typeof mountPage>

const settle = async () => {
  for (let tick = 0; tick < 10; tick++) await new Promise(resolve => setTimeout(resolve, 0))
}

const intervalSwitch = (wrapper: Wrapper) => wrapper.findComponent(SegmentedSwitch)

const chip = (wrapper: Wrapper, label: string) =>
  intervalSwitch(wrapper)
    .findAll('button')
    .find(button => button.text() === label)!

const pressed = (wrapper: Wrapper) =>
  intervalSwitch(wrapper)
    .findAll('button[aria-pressed="true"]')
    .map(button => button.text())

const spoken = (wrapper: Wrapper) => intervalSwitch(wrapper).find('[role="status"]').text()

const has = (wrapper: Wrapper, selector: string) => wrapper.find(selector).exists()

const monthCell = (wrapper: Wrapper, title: string) =>
  wrapper.find(`.monthly-profit-calendar .calendar-grid [aria-label^="${title},"]`)

const monthLabel = (wrapper: Wrapper) =>
  wrapper.find('.monthly-profit-calendar .period-label').text()

const weekCell = (wrapper: Wrapper, name: string) =>
  wrapper.find(`.weekly-profit-calendar .weekly-grid [aria-label^="${name}"]`)

const weekLabel = (wrapper: Wrapper) => wrapper.find('.weekly-profit-calendar .period-label').text()

const platform = (wrapper: Wrapper, name: string) =>
  wrapper.findAll('.platform-buttons button').find(button => button.text() === name)!

const retryButton = (wrapper: Wrapper) =>
  wrapper.find('.monthly-profit-calendar .alert-warning button')

const nextPageSkeleton = (wrapper: Wrapper) =>
  wrapper.findAllComponents(SkeletonLoader).some(loader => loader.props('type') === 'text')

const recordDaily = (wrapper: Wrapper) => {
  const seen = wrapper.findAll('.daily-profit-calendar').map(() => 'daily')
  new MutationObserver(records =>
    records.forEach(record =>
      record.addedNodes.forEach(node => {
        if (!(node instanceof Element)) return
        if (node.matches('.daily-profit-calendar') || node.querySelector('.daily-profit-calendar'))
          seen.push('daily')
      })
    )
  ).observe(wrapper.element, { childList: true, subtree: true })
  return seen
}

const showMonthly = async (wrapper: Wrapper) => {
  await chip(wrapper, 'Monthly').trigger('click')
  await settle()
}

describe('PortfolioSummary interval', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem(STORAGE_KEYS.SELECTED_SUMMARY_PLATFORMS, JSON.stringify(PLATFORMS))
    toasts.value = []
    vi.clearAllMocks()
    vi.mocked(portfolioSummaryService.getHistorical).mockResolvedValue(historicalPage(1))
    vi.mocked(portfolioSummaryService.getCurrent).mockResolvedValue(TODAY_SUMMARY)
    vi.mocked(portfolioSummaryService.getRangeChange).mockResolvedValue({
      changeAmount: 0,
      changePercent: 0,
      addedAmount: 0,
      openingProfit: 0,
    })
    vi.mocked(portfolioSummaryService.getBenchmark).mockResolvedValue([])
    vi.mocked(portfolioSummaryService.getIntraday).mockResolvedValue([])
    vi.mocked(transactionsService.getPlatforms).mockResolvedValue(PLATFORMS)
    history.mockReset().mockResolvedValue(SERIES_RESPONSE)
    vi.mocked(portfolioSummaryService.getSeries).mockImplementation(async range =>
      range === 'MAX' ? history() : SERIES_RESPONSE
    )
  })

  afterEach(() => vi.useRealTimers())

  it('opens Daily by default', async () => {
    const wrapper = mountPage()

    await settle()

    expect([
      has(wrapper, '.daily-profit-calendar'),
      has(wrapper, '.monthly-profit-calendar'),
      pressed(wrapper),
    ]).toEqual([true, false, ['Daily']])
  })

  it('offers Daily, Weekly, Monthly and Yearly', async () => {
    const wrapper = mountPage()

    await settle()

    expect(
      intervalSwitch(wrapper)
        .findAll('button')
        .map(button => button.text())
    ).toEqual(['Daily', 'Weekly', 'Monthly', 'Yearly'])
  })

  it('shows the bars and the table of years after switching to Yearly', async () => {
    localStorage.setItem(STORAGE_KEYS.SUMMARY_INTERVAL, 'monthly')
    const wrapper = mountPage()
    await settle()

    await chip(wrapper, 'Yearly').trigger('click')

    expect([
      wrapper.findAll('.yearly-profit-calendar .year-grid:not(.compact) .year-row').length,
      wrapper.find('.yearly-profit-calendar .period-label').text(),
      wrapper.findAll('tbody tr').length,
      spoken(wrapper),
    ]).toEqual([1, '2025 · from 27 Jun', 1, 'Yearly profit 2025'])
  })

  it('reads the running year as still open', async () => {
    vi.setSystemTime(new Date(2025, 11, 31, 12))
    localStorage.setItem(STORAGE_KEYS.SUMMARY_INTERVAL, 'yearly')
    const wrapper = mountPage()

    await settle()

    expect(wrapper.find('.yearly-profit-calendar .period-detail').text()).toContain('now at')
  })

  it('selects the latest week after switching from Monthly', async () => {
    localStorage.setItem(STORAGE_KEYS.SUMMARY_INTERVAL, 'monthly')
    const wrapper = mountPage()
    await settle()

    await chip(wrapper, 'Weekly').trigger('click')

    expect([has(wrapper, '[aria-busy="true"]'), weekLabel(wrapper), spoken(wrapper)]).toEqual([
      false,
      LATEST_WEEK,
      'Weekly profit Jun – Dec 2025',
    ])
  })

  it('shows placeholders, not old weeks, after a platform change', async () => {
    localStorage.setItem(STORAGE_KEYS.SUMMARY_INTERVAL, 'weekly')
    const changed = deferred<PortfolioSummaryDto[]>()
    history.mockResolvedValueOnce(SERIES_RESPONSE).mockReturnValue(changed.promise)
    const wrapper = mountPage()
    await settle()
    await weekCell(wrapper, 'Week 51 ·').trigger('click')
    await platform(wrapper, 'LHV').trigger('click')
    await settle()
    const placeholder = [
      has(wrapper, '.weekly-profit-calendar[aria-hidden="true"]'),
      wrapper.findAll('tbody tr').length,
    ]

    changed.resolve(SERIES_RESPONSE)
    await settle()

    expect([placeholder, weekLabel(wrapper)]).toEqual([[true, 0], LATEST_WEEK])
  })

  it('never asks for another daily page in Weekly', async () => {
    localStorage.setItem(STORAGE_KEYS.SUMMARY_INTERVAL, 'weekly')
    vi.mocked(portfolioSummaryService.getHistorical)
      .mockResolvedValueOnce(historicalPage(3))
      .mockReturnValue(new Promise(() => {}))
    const wrapper = mountPage()
    await settle()

    scroll.load()
    await settle()

    expect([scroll.canLoadMore(), nextPageSkeleton(wrapper)]).toEqual([false, false])
  })

  it('keeps Daily behind a veil reading Loading weeks while Weekly first loads', async () => {
    const max = deferred<PortfolioSummaryDto[]>()
    history.mockReturnValue(max.promise)
    const wrapper = mountPage()
    await settle()
    await chip(wrapper, 'Weekly').trigger('click')
    await settle()
    const pending = [
      has(wrapper, '.daily-profit-calendar'),
      wrapper.find('[aria-busy="true"] .loading-veil.delayed').text(),
    ]

    max.resolve(SERIES_RESPONSE)
    await settle()

    expect([
      pending,
      weekLabel(wrapper),
      wrapper.findAll('tbody tr').length,
      spoken(wrapper),
    ]).toEqual([[true, 'Loading weeks'], LATEST_WEEK, 28, 'Weekly profit Jun – Dec 2025'])
  })

  it('opens a stored Monthly with placeholders and never renders Daily first', async () => {
    localStorage.setItem(STORAGE_KEYS.SUMMARY_INTERVAL, 'monthly')
    const max = deferred<PortfolioSummaryDto[]>()
    history.mockReturnValue(max.promise)
    const wrapper = mountPage()
    const daily = recordDaily(wrapper)
    await settle()
    const placeholder = has(wrapper, '.monthly-profit-calendar[aria-hidden="true"]')

    max.resolve(SERIES_RESPONSE)
    await settle()

    expect([daily, placeholder, has(wrapper, '.monthly-profit-calendar .calendar-grid')]).toEqual([
      [],
      true,
      true,
    ])
  })

  it('keeps Daily busy behind the delayed veil while Monthly first loads', async () => {
    const max = deferred<PortfolioSummaryDto[]>()
    history.mockReturnValue(max.promise)
    const wrapper = mountPage()
    await settle()
    const monthly = chip(wrapper, 'Monthly')
    monthly.element.focus()

    await showMonthly(wrapper)
    const pending = [
      pressed(wrapper),
      document.activeElement === monthly.element,
      has(wrapper, '.daily-profit-calendar'),
      wrapper.find('[aria-busy="true"] .loading-veil.delayed').text(),
    ]
    max.resolve(SERIES_RESPONSE)
    await settle()

    expect([
      pending,
      has(wrapper, '.monthly-profit-calendar .calendar-grid'),
      wrapper.findAll('tbody tr').length,
      spoken(wrapper),
    ]).toEqual([
      [['Monthly'], true, true, 'Loading months'],
      true,
      7,
      'Monthly profit Jun – Dec 2025',
    ])
  })

  it('takes the veiled Daily out of the keyboard order while Monthly first loads', async () => {
    history.mockReturnValue(new Promise(() => {}))
    const wrapper = mountPage()
    await settle()
    const daily = wrapper.findAll('[inert]').length

    await showMonthly(wrapper)

    expect([daily, wrapper.findAll('[aria-busy="true"] > [inert]').length]).toEqual([0, 2])
  })

  it('asks for no other daily page while the placeholder is shown', async () => {
    const current = deferred<PortfolioSummaryDto>()
    vi.mocked(portfolioSummaryService.getHistorical).mockResolvedValue(historicalPage(3))
    vi.mocked(portfolioSummaryService.getCurrent).mockReturnValue(current.promise)
    mountPage()
    await settle()
    const early = scroll.canLoadMore()

    current.resolve(TODAY_SUMMARY)
    await settle()

    expect([early, scroll.canLoadMore()]).toEqual([false, true])
  })

  it('asks for no other daily page after one has failed', async () => {
    vi.mocked(portfolioSummaryService.getHistorical)
      .mockResolvedValueOnce(historicalPage(3))
      .mockRejectedValue(new Error('down'))
    const wrapper = mountPage()
    await settle()

    scroll.load()
    await settle()

    expect([has(wrapper, '.portfolio-headline'), scroll.canLoadMore()]).toEqual([true, false])
  })

  it('shows that older days are on their way while a refresh is still running', async () => {
    vi.mocked(portfolioSummaryService.getHistorical)
      .mockResolvedValueOnce(historicalPage(3))
      .mockReturnValue(new Promise(() => {}))
    const queryClient = createQueryClient()
    const wrapper = mountPage(queryClient)
    await settle()
    queryClient.invalidateQueries({ queryKey: ['portfolio-summary', 'historical'] })
    await settle()

    scroll.load()
    await settle()

    expect(nextPageSkeleton(wrapper)).toBe(true)
  })

  it('says when only today could not be loaded and still offers older days', async () => {
    vi.mocked(portfolioSummaryService.getHistorical).mockResolvedValue(historicalPage(3))
    vi.mocked(portfolioSummaryService.getCurrent).mockRejectedValue(new Error('Server is down'))
    const wrapper = mountPage()

    await settle()

    expect([
      wrapper.findAll('.alert-danger').map(alert => alert.text()),
      scroll.canLoadMore(),
    ]).toEqual([['Server is down'], true])
  })

  it('stops daily paging as soon as Monthly is pressed', async () => {
    vi.mocked(portfolioSummaryService.getHistorical).mockResolvedValue(historicalPage(3))
    history.mockReturnValue(new Promise(() => {}))
    const wrapper = mountPage()
    await settle()
    const daily = scroll.canLoadMore()

    await showMonthly(wrapper)

    expect([daily, scroll.canLoadMore()]).toEqual([true, false])
  })

  it('never asks for another daily page in Monthly', async () => {
    localStorage.setItem(STORAGE_KEYS.SUMMARY_INTERVAL, 'monthly')
    vi.mocked(portfolioSummaryService.getHistorical)
      .mockResolvedValueOnce(historicalPage(3))
      .mockReturnValue(new Promise(() => {}))
    const wrapper = mountPage()
    await settle()
    scroll.load()
    await settle()
    const monthly = [scroll.canLoadMore(), nextPageSkeleton(wrapper)]

    await chip(wrapper, 'Daily').trigger('click')
    await settle()

    expect([monthly, [scroll.canLoadMore(), nextPageSkeleton(wrapper)]]).toEqual([
      [false, false],
      [true, true],
    ])
  })

  it('returns to Daily with a toast when MAX history fails', async () => {
    history.mockRejectedValue(new Error('down'))
    const wrapper = mountPage()
    await settle()

    await showMonthly(wrapper)

    expect([
      history.mock.calls.length,
      pressed(wrapper),
      localStorage.getItem(STORAGE_KEYS.SUMMARY_INTERVAL),
      toasts.value.map(toast => toast.message),
    ]).toEqual([2, ['Daily'], 'monthly', [LOAD_FAILED]])
  })

  it('ignores a late MAX failure after switching back to Daily', async () => {
    const max = deferred<PortfolioSummaryDto[]>()
    history.mockReturnValueOnce(max.promise).mockRejectedValue(new Error('down'))
    const wrapper = mountPage()
    await settle()
    await showMonthly(wrapper)
    await chip(wrapper, 'Daily').trigger('click')

    max.reject(new Error('down'))
    await settle()

    expect([history.mock.calls.length, pressed(wrapper), toasts.value]).toEqual([2, ['Daily'], []])
  })

  it('shows placeholders, not old months, after a platform change', async () => {
    localStorage.setItem(STORAGE_KEYS.SUMMARY_INTERVAL, 'monthly')
    history.mockResolvedValueOnce(SERIES_RESPONSE).mockReturnValue(new Promise(() => {}))
    const wrapper = mountPage()
    await settle()
    const before = has(wrapper, '.monthly-profit-calendar .calendar-grid')

    await platform(wrapper, 'LHV').trigger('click')
    await settle()

    expect([
      before,
      has(wrapper, '.monthly-profit-calendar[aria-hidden="true"]'),
      wrapper.findAll('tbody tr').length,
    ]).toEqual([true, true, 0])
  })

  it('retries a failed MAX refresh from the notice', async () => {
    localStorage.setItem(STORAGE_KEYS.SUMMARY_INTERVAL, 'monthly')
    const retried = deferred<PortfolioSummaryDto[]>()
    history
      .mockResolvedValueOnce(SERIES_RESPONSE)
      .mockRejectedValueOnce(new Error('down'))
      .mockRejectedValueOnce(new Error('down'))
      .mockReturnValueOnce(retried.promise)
    const queryClient = createQueryClient()
    const wrapper = mountPage(queryClient)
    await settle()
    await queryClient.invalidateQueries({ queryKey: ['portfolio-summary'] })
    await settle()
    const failed = retryButton(wrapper).text()
    await retryButton(wrapper).trigger('click')
    await settle()
    const retrying = retryButton(wrapper).text()

    retried.resolve(SERIES_RESPONSE)
    await settle()

    expect([failed, retrying, retryButton(wrapper).exists()]).toEqual([
      'Try again',
      'Retrying…',
      false,
    ])
  })

  it('selects the latest month after switching to cached platforms', async () => {
    localStorage.setItem(STORAGE_KEYS.SUMMARY_INTERVAL, 'monthly')
    const wrapper = mountPage()
    await settle()
    await platform(wrapper, 'TRADING212').trigger('click')
    await settle()
    await monthCell(wrapper, 'November 2025').trigger('click')
    const chosen = monthLabel(wrapper)

    await platform(wrapper, 'TRADING212').trigger('click')
    await settle()

    expect([chosen, monthLabel(wrapper)]).toEqual(['November 2025', 'December 2025'])
  })

  it("restores Daily's stored day after visiting Monthly", async () => {
    localStorage.setItem(STORAGE_KEYS.SUMMARY_CALENDAR_DAY, '2025-12-02')
    const wrapper = mountPage()
    await settle()
    await showMonthly(wrapper)
    await monthCell(wrapper, 'November 2025').trigger('click')

    await chip(wrapper, 'Daily').trigger('click')
    await settle()

    expect([
      wrapper.find('.daily-profit-calendar .selected').attributes('aria-label'),
      localStorage.getItem(STORAGE_KEYS.SUMMARY_CALENDAR_DAY),
    ]).toEqual([expect.stringMatching(/^Tue 2 Dec 2025,/), '2025-12-02'])
  })

  it('selects the latest month again after leaving Monthly', async () => {
    const wrapper = mountPage()
    await settle()
    await showMonthly(wrapper)
    await monthCell(wrapper, 'November 2025').trigger('click')
    const chosen = monthLabel(wrapper)

    await chip(wrapper, 'Daily').trigger('click')
    await showMonthly(wrapper)

    expect([chosen, monthLabel(wrapper)]).toEqual(['November 2025', 'December 2025'])
  })
})
