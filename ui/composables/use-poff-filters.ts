import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { SettingName } from '../models/generated/domain-models'
import type { City } from '../utils/poff'
import { SORTS, type FilmSort } from '../utils/poff-films'
import { useSetting } from './use-setting'

export const CITIES: City[] = ['Tallinn', 'Tartu']

export const SHARED_FILTERS = ['city', 'day', 'rated', 'available', 'genre']

export const usePoffFilters = () => {
  const route = useRoute()
  const router = useRouter()
  const set = (key: string, value?: string) =>
    router.replace({ query: { ...route.query, [key]: value } })
  const text = (key: string) =>
    computed({
      get: () => (typeof route.query[key] === 'string' ? route.query[key] : null),
      set: (value: string | null) => set(key, value ?? undefined),
    })
  const flag = (key: string) =>
    computed({
      get: () => route.query[key] === '1',
      set: (on: boolean) => set(key, on ? '1' : undefined),
    })
  const remembered = useSetting<City>(SettingName.POFF_CITY, CITIES)
  const city = computed({
    get: (): City => CITIES.find(c => c.toLowerCase() === route.query.city) ?? remembered.value,
    set: (city: City) => {
      remembered.value = city
      set('city', city.toLowerCase())
    },
  })
  return {
    day: text('day'),
    film: text('film'),
    query: text('q'),
    city,
    rated: flag('rated'),
    available: flag('available'),
    genre: text('genre'),
    showing: computed({
      get: () => route.query.showing !== '0',
      set: (on: boolean) => set('showing', on ? undefined : '0'),
    }),
    programme: text('programme'),
    person: text('person'),
    sort: computed({
      get: (): FilmSort => {
        const sort = route.query.sort
        return typeof sort === 'string' && sort in SORTS ? (sort as FilmSort) : 'top'
      },
      set: (sort: FilmSort) => set('sort', sort === 'top' ? undefined : sort),
    }),
  }
}
