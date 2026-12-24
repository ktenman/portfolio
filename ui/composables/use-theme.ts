import { computed, watch, type ComputedRef, type Ref } from 'vue'
import { useColorMode } from '@vueuse/core'
import { STORAGE_KEYS } from '../constants'
import type { Theme, UserPreferenceDto } from '../models/generated/domain-models'
import { preferencesService } from '../services/api'

export type ThemeChoice = 'auto' | 'light' | 'dark'

const CHOICES: readonly string[] = ['auto', 'light', 'dark']

const mode = useColorMode({ attribute: 'data-theme', storageKey: STORAGE_KEYS.THEME })

watch(
  mode.store,
  choice => {
    if (!CHOICES.includes(choice)) mode.store.value = 'auto'
  },
  { immediate: true }
)

const dark = computed(() => mode.state.value === 'dark')

watch(
  dark,
  value =>
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', value ? '#191512' : '#fcfaf6'),
  { immediate: true }
)

let chosen = false
let saving = Promise.resolve()

const choose = (next: ThemeChoice) => {
  chosen = true
  mode.store.value = next
  saving = saving
    .then(() => preferencesService.save(next.toUpperCase() as Theme))
    .catch(() => undefined)
}

const recall = async (answer: Promise<UserPreferenceDto | null>) => {
  const saved = await answer
  if (!saved || chosen) return
  mode.store.value = saved.theme.toLowerCase() as ThemeChoice
}

export function useTheme(): {
  theme: Ref<ThemeChoice>
  dark: ComputedRef<boolean>
  choose: (next: ThemeChoice) => void
  recall: (answer: Promise<UserPreferenceDto | null>) => Promise<void>
} {
  return { theme: mode.store, dark, choose, recall }
}
