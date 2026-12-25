import { computed, type Ref, ref, watch } from 'vue'
import { replaceEqualDeep } from '@tanstack/vue-query'
import { useLocalStorage } from '@vueuse/core'
import type { SettingName } from '../models/generated/domain-models'
import { getFilterParam } from '../services/etf-chart-service'
import { isRecalled, rewriteSetting, SETTINGS, useSetting } from './use-setting'

export function usePlatformFilter(name: SettingName, availablePlatforms: Ref<string[]>) {
  const setting = useSetting<string[]>(name)
  const lastAvailable = useLocalStorage<string[]>(`${SETTINGS[name].key}_available`, [], {
    writeDefaults: false,
  })
  const isNoneSelected = ref(false)

  watch(setting, platforms => {
    if (platforms.length > 0) isNoneSelected.value = false
  })

  const options = computed(() =>
    availablePlatforms.value.length > 0 ? availablePlatforms.value : lastAvailable.value
  )

  watch(
    [availablePlatforms, isRecalled],
    ([available]) => {
      if (available.length === 0) return
      lastAvailable.value = available
      const isEveryStored = available.every(platform => setting.value.includes(platform))
      if (isEveryStored) rewriteSetting(name, [])
    },
    { immediate: true }
  )

  const findSelected = () => {
    if (isNoneSelected.value) return []
    if (options.value.length === 0) return setting.value
    const selected = options.value.filter(platform => setting.value.includes(platform))
    return selected.length > 0 ? selected : options.value
  }

  const selectedPlatforms = computed<string[]>(previous =>
    replaceEqualDeep(previous, findSelected())
  )

  const isEverySelected = (platforms: string[]) => platforms.length === options.value.length

  const select = (platforms: string[]) => {
    isNoneSelected.value = platforms.length === 0
    setting.value = isEverySelected(platforms) ? [] : platforms
  }

  const togglePlatform = (platform: string) => {
    const selected = selectedPlatforms.value
    select(
      selected.includes(platform)
        ? selected.filter(other => other !== platform)
        : [...selected, platform]
    )
  }

  const toggleAllPlatforms = () =>
    select(isEverySelected(selectedPlatforms.value) ? [] : options.value)

  const activePlatforms = computed(() => getFilterParam(selectedPlatforms.value, options.value))

  return { options, selectedPlatforms, activePlatforms, togglePlatform, toggleAllPlatforms }
}
