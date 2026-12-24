import { shallowRef } from 'vue'
import type { PlatformDto } from '../models/generated/domain-models'

const platformDisplayNames = shallowRef<Record<string, string>>({})

export const setPlatformDisplayNames = (platforms: PlatformDto[]) => {
  platformDisplayNames.value = Object.fromEntries(platforms.map(p => [p.name, p.displayName]))
}

export const formatPlatformName = (platform: string): string =>
  platformDisplayNames.value[platform] || platform
