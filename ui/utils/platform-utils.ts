import { useLocalStorage } from '@vueuse/core'
import { STORAGE_KEYS } from '../constants'
import type { PlatformDto } from '../models/generated/domain-models'

const platformDisplayNames = useLocalStorage<Record<string, string>>(
  STORAGE_KEYS.PLATFORM_NAMES,
  {}
)

export const setPlatformDisplayNames = (platforms: PlatformDto[]) => {
  platformDisplayNames.value = Object.fromEntries(platforms.map(p => [p.name, p.displayName]))
}

export const formatPlatformName = (platform: string): string =>
  platformDisplayNames.value[platform] || platform
