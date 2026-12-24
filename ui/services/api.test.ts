import { describe, it, expect, vi, beforeEach } from 'vitest'
import { httpClient } from '../utils/http-client'
import {
  diversificationService,
  instrumentsService,
  logoService,
  portfolioSummaryService,
  poffService,
  preferencesService,
  radioService,
  transactionsService,
  utilityService,
} from './api'
import {
  BenchmarkIndex,
  Platform,
  SettingName,
  Station,
  Theme,
  TimeRange,
} from '../models/generated/domain-models'
import type { AllocationDto } from '../models/generated/domain-models'
import type { CachedState } from '../components/diversification/types'

vi.mock('../utils/http-client', () => ({
  httpClient: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
  },
}))

const PLATFORMS = [Platform.TRADING212, Platform.LIGHTYEAR]
const ALLOCATIONS: AllocationDto[] = [{ instrumentId: 7, percentage: 100 }]
const CONFIG: CachedState = {
  allocations: [{ instrumentId: 7, value: 100 }],
  inputMode: 'percentage',
}

describe('api services', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(httpClient.get).mockResolvedValue({} as never)
    vi.mocked(httpClient.post).mockResolvedValue({} as never)
    vi.mocked(httpClient.put).mockResolvedValue({} as never)
  })

  it.each([
    [
      'transactions.getAll',
      () => transactionsService.getAll(PLATFORMS, '2026-01-01', '2026-02-01'),
      'get',
      '/transactions',
      { params: { platforms: PLATFORMS, fromDate: '2026-01-01', untilDate: '2026-02-01' } },
    ],
    [
      'transactions.getAll bare',
      () => transactionsService.getAll(),
      'get',
      '/transactions',
      { params: {} },
    ],
    [
      'transactions.getPlatforms',
      () => transactionsService.getPlatforms(),
      'get',
      '/transactions/platforms',
      undefined,
    ],
    [
      'instruments.getAll',
      () => instrumentsService.getAll(PLATFORMS, TimeRange.ONE_WEEK),
      'get',
      '/instruments',
      { params: { period: TimeRange.ONE_WEEK, platforms: PLATFORMS } },
    ],
    [
      'instruments.getAll bare',
      () => instrumentsService.getAll(),
      'get',
      '/instruments',
      { params: { period: TimeRange.ONE_DAY } },
    ],
    [
      'instruments.create',
      () => instrumentsService.create({ symbol: 'AAPL' }),
      'post',
      '/instruments',
      { symbol: 'AAPL' },
    ],
    [
      'instruments.update',
      () => instrumentsService.update(7, { symbol: 'AAPL' }),
      'put',
      '/instruments/7',
      { symbol: 'AAPL' },
    ],
    [
      'instruments.refreshPrices',
      () => instrumentsService.refreshPrices(),
      'post',
      '/instruments/refresh-prices',
      undefined,
    ],
    [
      'summary.getHistorical',
      () => portfolioSummaryService.getHistorical(2, 25, PLATFORMS),
      'get',
      '/portfolio-summary/historical',
      { params: { page: 2, size: 25, platforms: PLATFORMS } },
    ],
    [
      'summary.getHistorical without platforms',
      () => portfolioSummaryService.getHistorical(0, 10, []),
      'get',
      '/portfolio-summary/historical',
      { params: { page: 0, size: 10 } },
    ],
    [
      'summary.getCurrent',
      () => portfolioSummaryService.getCurrent(PLATFORMS),
      'get',
      '/portfolio-summary/current',
      { params: { platforms: PLATFORMS } },
    ],
    [
      'summary.getCurrent without platforms',
      () => portfolioSummaryService.getCurrent([]),
      'get',
      '/portfolio-summary/current',
      { params: {} },
    ],
    [
      'summary.getSeries',
      () => portfolioSummaryService.getSeries(TimeRange.ONE_YEAR, PLATFORMS),
      'get',
      '/portfolio-summary/series',
      { params: { range: TimeRange.ONE_YEAR, platforms: PLATFORMS } },
    ],
    [
      'summary.getBenchmark',
      () => portfolioSummaryService.getBenchmark(TimeRange.ONE_YEAR, BenchmarkIndex.SP500),
      'get',
      '/portfolio-summary/benchmark',
      { params: { range: TimeRange.ONE_YEAR, index: BenchmarkIndex.SP500 } },
    ],
    [
      'summary.getRangeChange',
      () => portfolioSummaryService.getRangeChange(TimeRange.ONE_MONTH),
      'get',
      '/portfolio-summary/range-change',
      { params: { range: TimeRange.ONE_MONTH } },
    ],
    [
      'summary.getXirrWindows',
      () => portfolioSummaryService.getXirrWindows(PLATFORMS),
      'get',
      '/portfolio-summary/xirr-windows',
      { params: { platforms: PLATFORMS } },
    ],
    [
      'summary.getAnnualWindows',
      () => portfolioSummaryService.getAnnualWindows(),
      'get',
      '/portfolio-summary/annual-windows',
      { params: {} },
    ],
    [
      'diversification.getAvailableEtfs',
      () => diversificationService.getAvailableEtfs(),
      'get',
      '/diversification/available-etfs',
      undefined,
    ],
    [
      'diversification.calculate',
      () => diversificationService.calculate(ALLOCATIONS),
      'post',
      '/diversification/calculate',
      { allocations: ALLOCATIONS },
    ],
    [
      'diversification.saveConfig',
      () => diversificationService.saveConfig(CONFIG),
      'put',
      '/diversification/config',
      CONFIG,
    ],
    [
      'utility.getCalculationResult',
      () => utilityService.getCalculationResult(),
      'get',
      '/calculator',
      undefined,
    ],
    ['utility.getBuildInfo', () => utilityService.getBuildInfo(), 'get', '/build-info', undefined],
    ['radio.recordings', () => radioService.recordings(), 'get', '/radio', undefined],
    ['poff.catalogue', () => poffService.catalogue(), 'get', '/poff/catalogue', undefined],
    ['poff.enabled', () => poffService.enabled(), 'get', '/poff/enabled', undefined],
    [
      'radio.transcript',
      () => radioService.transcript('2026-10-17'),
      'get',
      '/radio/2026-10-17/transcript',
      undefined,
    ],
    [
      'radio.jingle',
      () => radioService.jingle('2026-10-17', 1, { saved: true }),
      'put',
      '/radio/2026-10-17/cuts/1/jingle',
      { saved: true },
    ],
    [
      'radio.position',
      () => radioService.position('2026-10-17'),
      'get',
      '/radio/2026-10-17/position',
      undefined,
    ],
    [
      'radio.savePosition',
      () => radioService.savePosition('2026-10-17', { seconds: 2296.5 }),
      'put',
      '/radio/2026-10-17/position',
      { seconds: 2296.5 },
    ],
    ['radio.player', () => radioService.player(), 'get', '/radio/player', undefined],
    [
      'radio.savePlayer',
      () => radioService.savePlayer({ recording: '2026-10-17', station: null }),
      'put',
      '/radio/player',
      { recording: '2026-10-17', station: null },
    ],
    [
      'radio.saveSpot',
      () => radioService.saveSpot({ x: 0.25, y: 1 }),
      'put',
      '/radio/player/spot',
      { x: 0.25, y: 1 },
    ],
    [
      'radio.saveRate',
      () => radioService.saveRate({ rate: 1.1 }),
      'put',
      '/radio/player/rate',
      { rate: 1.1 },
    ],
    [
      'radio.search',
      () => radioService.search('valimised', '2026-10-17', Station.ARIPAEV),
      'get',
      '/radio/search',
      { params: { q: 'valimised', after: '2026-10-17', station: Station.ARIPAEV } },
    ],
    [
      'radio.day',
      () => radioService.day('2026-10-17', Station.ARIPAEV),
      'get',
      '/radio/schedule',
      { params: { date: '2026-10-17', station: Station.ARIPAEV } },
    ],
    ['radio.stations', () => radioService.stations(), 'get', '/radio/station', undefined],
    ['preferences.get', () => preferencesService.get(), 'get', '/preferences', undefined],
    [
      'preferences.save',
      () => preferencesService.save(Theme.DARK),
      'put',
      '/preferences',
      { theme: Theme.DARK },
    ],
    [
      'preferences.saveSetting',
      () => preferencesService.saveSetting(SettingName.SUMMARY_PLATFORMS, ['LHV']),
      'put',
      '/preferences/settings/SUMMARY_PLATFORMS',
      ['LHV'],
    ],
  ])('%s calls the right endpoint', async (_name, call, method, url, payload) => {
    await call()

    const mock = vi.mocked(httpClient[method as 'get' | 'post' | 'put'])
    expect(mock).toHaveBeenCalledWith(...(payload === undefined ? [url] : [url, payload]))
  })

  it('sends recalculate with an extended timeout and no body', async () => {
    await portfolioSummaryService.recalculate()

    expect(httpClient.post).toHaveBeenCalledWith('/portfolio-summary/recalculate', undefined, {
      timeout: 60000,
    })
  })

  it('rejects getConfig when the request fails', async () => {
    vi.mocked(httpClient.get).mockRejectedValueOnce(new Error('Päring aegus'))

    await expect(diversificationService.getConfig()).rejects.toThrow('Päring aegus')
  })

  it('builds a proxied logo url from a uuid', () => {
    expect(logoService.getLogoUrl('550e8400-e29b-41d4-a716-446655440000')).toBe(
      '/api/logos/550e8400-e29b-41d4-a716-446655440000'
    )
  })

  it('waits a minute for a logo replacement, as a job can hold the holding that long', async () => {
    const request = { holdingUuid: '550e8400-e29b-41d4-a716-446655440000', candidateIndex: 5 }

    await logoService.replaceLogo(request)

    expect(httpClient.post).toHaveBeenCalledWith('/logos/replace', request, { timeout: 60000 })
  })

  it('uploads a logo to its owner uuid and waits a minute', async () => {
    await logoService.uploadLogo('550e8400-e29b-41d4-a716-446655440000', new File(['õ'], 'a.png'))

    expect(httpClient.post).toHaveBeenCalledWith(
      '/logos/550e8400-e29b-41d4-a716-446655440000',
      expect.any(FormData),
      { timeout: 60000 }
    )
  })

  it('sends the uploaded logo in the file field', async () => {
    const file = new File(['õ'], 'tuleva.png', { type: 'image/png' })

    await logoService.uploadLogo('550e8400-e29b-41d4-a716-446655440000', file)

    const form = vi.mocked(httpClient.post).mock.lastCall?.[1] as FormData
    expect((form.get('file') as File).name).toBe('tuleva.png')
  })

  it('propagates request errors to the caller', async () => {
    const failure = new Error('Network error')
    vi.mocked(httpClient.get).mockRejectedValueOnce(failure)

    await expect(utilityService.getCalculationResult()).rejects.toThrow(failure)
  })

  it('should send a radio cut review without waiting for the render', async () => {
    await radioService.review('2026-10-17', { removed: [0, 2, 3] })

    expect(httpClient.put).toHaveBeenCalledWith('/radio/2026-10-17/cuts', { removed: [0, 2, 3] })
  })

  it('should ask for the digest build', async () => {
    await radioService.digestBuild()
    expect(httpClient.get).toHaveBeenCalledWith('/radio/digests/build')
  })

  it('should read no content as no digest build', async () => {
    vi.mocked(httpClient.get).mockResolvedValueOnce(undefined as never)
    expect(await radioService.digestBuild()).toBeNull()
  })

  it('should build the address of a radio file', () => {
    expect(radioService.fileUrl('2026-10-17', 'raw.mp3')).toBe('/api/radio/2026-10-17/raw.mp3')
  })
})
