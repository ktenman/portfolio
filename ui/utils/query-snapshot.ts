import {
  dehydrate,
  hydrate,
  type DehydratedState,
  type InfiniteData,
  type QueryClient,
  type QueryKey,
} from '@tanstack/vue-query'
import { useDebounceFn } from '@vueuse/core'

type SavedQuery = DehydratedState['queries'][number]

const STORE = 'portfolio-query-snapshot'
const PATH = '/query-snapshot'
const KEPT = ['portfolio-summary', 'transactions', 'instruments']
const LOADED_ON_DEMAND = 'daily-calendar-history'
const MAX_QUERIES = 30
const MAX_AGE = 24 * 60 * 60 * 1000
const SETTLE_TIME = 2000
const DELETE_TIME = 1000

let isForgotten = false

const isKept = ({ queryKey: [page, part] }: { queryKey: QueryKey }) =>
  KEPT.includes(String(page)) && part !== LOADED_ON_DEMAND

const withFirstPage = (query: SavedQuery): SavedQuery => {
  if (query.queryType !== 'infinite') return query
  const { pages, pageParams } = query.state.data as InfiniteData<unknown>
  const data = { pages: pages.slice(0, 1), pageParams: pageParams.slice(0, 1) }
  return { ...query, state: { ...query.state, data } }
}

const restore = async (client: QueryClient, version: string) => {
  const cache = await caches.open(STORE)
  const saved = await (await cache.match(PATH))?.json()
  if (saved?.version !== version) return
  const oldest = Date.now() - MAX_AGE
  const queries = (saved.queries as SavedQuery[]).filter(
    ({ state }) => state.dataUpdatedAt > oldest
  )
  hydrate(client, { queries })
  await client.invalidateQueries({ refetchType: 'none' })
}

const save = async (client: QueryClient, version: string) => {
  if (isForgotten || client.isFetching({ predicate: isKept })) return
  const queries = dehydrate(client, {
    shouldDehydrateMutation: () => false,
    shouldDehydrateQuery: query => query.state.status === 'success' && isKept(query),
  })
    .queries.sort((one, other) => other.state.dataUpdatedAt - one.state.dataUpdatedAt)
    .slice(0, MAX_QUERIES)
    .map(withFirstPage)
  const cache = await caches.open(STORE)
  await cache.put(PATH, new Response(JSON.stringify({ version, queries })))
}

export const keepSnapshot = async (client: QueryClient, version: string) => {
  KEPT.forEach(key => client.setQueryDefaults([key], { gcTime: MAX_AGE }))
  await restore(client, version).catch(() => undefined)
  const saveSettled = useDebounceFn(() => save(client, version).catch(() => undefined), SETTLE_TIME)
  client.getQueryCache().subscribe(event => {
    if (event.type === 'updated' && event.action.type === 'success' && isKept(event.query)) {
      saveSettled()
    }
  })
}

export const forgetSnapshot = async () => {
  isForgotten = true
  const timeout = new Promise(resolve => setTimeout(resolve, DELETE_TIME))
  await Promise.race([globalThis.caches?.delete(STORE), timeout]).catch(() => undefined)
}
