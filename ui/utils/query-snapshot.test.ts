import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, type InfiniteData } from '@tanstack/vue-query'

const HOUR = 60 * 60 * 1000
const SETTLED = 2000
const VERSION = 'https://õun.ee/assets/index-a1.js'
const SUMMARY = ['portfolio-summary', 'current', []]

const createCaches = () => {
  const stores = new Map<string, Map<string, string>>()
  const put = vi.fn()
  const open = async (name: string) => {
    const store = stores.get(name) ?? new Map<string, string>()
    stores.set(name, store)
    return {
      match: async (path: string) => (store.has(path) ? new Response(store.get(path)) : undefined),
      put: async (path: string, response: Response) => {
        put()
        store.set(path, await response.text())
      },
    }
  }
  return {
    stores,
    put,
    open,
    has: async (name: string) => stores.has(name),
    delete: async (name: string) => stores.delete(name),
  }
}

const start = async (version = VERSION) => {
  vi.resetModules()
  const { keepSnapshot, forgetSnapshot } = await import('./query-snapshot')
  const client = new QueryClient()
  await keepSnapshot(client, version)
  return { client, forgetSnapshot }
}

const settle = () => vi.advanceTimersByTimeAsync(SETTLED)

const saveSummary = async () => {
  const { client } = await start()
  client.setQueryData(SUMMARY, { totalValue: 1234.5 })
  await settle()
}

describe('query snapshot', () => {
  let storage: ReturnType<typeof createCaches>

  beforeEach(() => {
    vi.useFakeTimers()
    storage = createCaches()
    vi.stubGlobal('caches', storage)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('restores the figures of the last visit, also under a key with an empty part', async () => {
    const first = await start()
    first.client.setQueryData(['transactions', undefined, 'Põhivara'], { transactions: [] })
    first.client.setQueryData(SUMMARY, { totalValue: 1234.5 })
    await settle()

    const { client } = await start()

    expect([
      client.getQueryData(['transactions', undefined, 'Põhivara']),
      client.getQueryData(SUMMARY),
    ]).toEqual([{ transactions: [] }, { totalValue: 1234.5 }])
  })

  it('ignores a snapshot of another version', async () => {
    await saveSummary()

    const { client } = await start('https://õun.ee/assets/index-b2.js')

    expect(client.getQueryData(SUMMARY)).toBeUndefined()
  })

  it('ignores figures older than a day', async () => {
    await saveSummary()
    await vi.advanceTimersByTimeAsync(24 * HOUR)

    const { client } = await start()

    expect(client.getQueryData(SUMMARY)).toBeUndefined()
  })

  it.each([
    { what: 'platforms, which decide what a filter saves', queryKey: ['transaction-platforms'] },
    { what: 'funds, which decide what an allocation keeps', queryKey: ['diversification-etfs'] },
    {
      what: 'the full history, which loads on demand',
      queryKey: ['portfolio-summary', 'daily-calendar-history', []],
    },
    { what: 'every other page', queryKey: ['radio'] },
  ])('leaves out $what', async ({ queryKey }) => {
    const first = await start()
    first.client.setQueryData(queryKey, ['Kuku'])
    first.client.setQueryData(SUMMARY, { totalValue: 1234.5 })
    await settle()

    const { client } = await start()

    expect(client.getQueryData(queryKey)).toBeUndefined()
  })

  it('keeps the thirty newest answers', async () => {
    const first = await start()
    Array.from({ length: 31 }, (_, index) =>
      first.client.setQueryData(['instruments', index], index, { updatedAt: Date.now() + index })
    )
    await settle()

    const { client } = await start()

    expect([
      client.getQueryCache().getAll().length,
      client.getQueryData(['instruments', 0]),
    ]).toEqual([30, undefined])
  })

  it('keeps only the first page of the past days', async () => {
    const first = await start()
    await first.client.fetchInfiniteQuery({
      queryKey: ['portfolio-summary', 'historical', []],
      queryFn: async ({ pageParam }) => `page ${pageParam}`,
      initialPageParam: 0,
      getNextPageParam: (_page, pages) => pages.length,
      pages: 3,
    })
    await settle()

    const { client } = await start()

    expect(
      client.getQueryData<InfiniteData<string>>(['portfolio-summary', 'historical', []])
    ).toEqual({ pages: ['page 0'], pageParams: [0] })
  })

  it('asks for every restored figure again, also for one that never gets old', async () => {
    await saveSummary()
    const { client } = await start()

    const answer = await client.fetchQuery({
      queryKey: SUMMARY,
      queryFn: async () => 'fresh',
      staleTime: Infinity,
    })

    expect(answer).toBe('fresh')
  })

  it('keeps the figures of a page that was left hours ago', async () => {
    const first = await start()
    first.client.setQueryData(['instruments'], ['VUAA'])
    await vi.advanceTimersByTimeAsync(5 * HOUR)
    first.client.setQueryData(SUMMARY, { totalValue: 1234.5 })
    await settle()

    const { client } = await start()

    expect(client.getQueryData(['instruments'])).toEqual(['VUAA'])
  })

  it('writes once, after the last running request has answered', async () => {
    const { client } = await start()
    client.setQueryData(SUMMARY, { totalValue: 1234.5 })
    client.prefetchQuery({
      queryKey: ['instruments'],
      queryFn: () => new Promise(resolve => setTimeout(() => resolve(['VUAA']), 3000)),
    })
    await settle()
    const early = storage.put.mock.calls.length

    await vi.advanceTimersByTimeAsync(2 * SETTLED)

    expect([early, storage.put.mock.calls.length]).toEqual([0, 1])
  })

  it('writes nothing after it was deleted', async () => {
    const { client, forgetSnapshot } = await start()
    client.setQueryData(SUMMARY, { totalValue: 1234.5 })
    await settle()
    client.setQueryData(SUMMARY, { totalValue: 1300 })

    await forgetSnapshot()
    await settle()
    client.setQueryData(SUMMARY, { totalValue: 1400 })
    await settle()

    expect(storage.stores.size).toBe(0)
  })

  it('writes nothing after another window deleted it', async () => {
    const other = await start()
    const { client } = await start()
    client.setQueryData(SUMMARY, { totalValue: 1234.5 })

    await other.forgetSnapshot()
    await settle()

    expect(storage.stores.size).toBe(0)
  })

  it('starts empty where the browser has no cache storage', async () => {
    vi.stubGlobal('caches', undefined)
    const { client, forgetSnapshot } = await start()
    client.setQueryData(SUMMARY, { totalValue: 1234.5 })
    await settle()

    await forgetSnapshot()

    expect((await start()).client.getQueryCache().getAll()).toEqual([])
  })

  it('starts empty where the browser refuses the cache storage', async () => {
    const refuse = () => Promise.reject(new DOMException('The operation is insecure'))
    vi.stubGlobal('caches', { open: refuse, has: refuse, delete: refuse })
    const { client, forgetSnapshot } = await start()
    client.setQueryData(SUMMARY, { totalValue: 1234.5 })
    await settle()

    await forgetSnapshot()

    expect((await start()).client.getQueryCache().getAll()).toEqual([])
  })

  it('stops waiting for a deletion that never ends', async () => {
    const { forgetSnapshot } = await start()
    vi.stubGlobal('caches', { ...storage, delete: () => new Promise(() => {}) })
    const deleted = vi.fn()
    forgetSnapshot().then(deleted)

    await vi.advanceTimersByTimeAsync(1000)

    expect(deleted).toHaveBeenCalledOnce()
  })
})
