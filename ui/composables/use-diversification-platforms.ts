import { ref, type Ref } from 'vue'
import { instrumentsService } from '../services/api'
import type { AllocationInput } from '../components/diversification/types'
import type { InstrumentDto } from '../models/generated/domain-models'

interface UseDiversificationPlatformsArgs {
  allocations: Ref<AllocationInput[]>
  availablePlatforms: Ref<string[]>
  onChanged: () => void
}

export function useDiversificationPlatforms(args: UseDiversificationPlatformsArgs) {
  const selectedPlatforms = ref<string[]>([])
  let valueById = new Map<number | null, number>()
  let valuedPlatforms: string[] = []

  const withCurrentValue = (allocation: AllocationInput): AllocationInput => ({
    ...allocation,
    currentValue:
      valuedPlatforms.length > 0 ? (valueById.get(allocation.instrumentId) ?? 0) : undefined,
  })

  const rememberValues = (instruments: InstrumentDto[]) => {
    valueById = new Map(instruments.map(i => [i.id, i.currentValue ?? 0]))
    valuedPlatforms = selectedPlatforms.value
  }

  const syncCurrentValues = async () => {
    const platforms = selectedPlatforms.value
    const response =
      platforms.length > 0 ? await instrumentsService.getAll(platforms).catch(() => null) : null
    if (platforms !== selectedPlatforms.value) return
    if (response || platforms !== valuedPlatforms) rememberValues(response?.instruments ?? [])
    args.allocations.value = args.allocations.value.map(withCurrentValue)
  }

  const setPlatforms = async (platforms: string[]) => {
    selectedPlatforms.value = [...platforms]
    await syncCurrentValues()
  }

  const choosePlatforms = (platforms: string[]) => {
    args.onChanged()
    return setPlatforms(platforms)
  }

  const togglePlatform = (platform: string) => {
    const chosen = selectedPlatforms.value
    return choosePlatforms(
      chosen.includes(platform) ? chosen.filter(p => p !== platform) : [...chosen, platform]
    )
  }

  const toggleAllPlatforms = () => {
    const all = args.availablePlatforms.value
    return choosePlatforms(selectedPlatforms.value.length === all.length ? [] : all)
  }

  return {
    selectedPlatforms,
    togglePlatform,
    toggleAllPlatforms,
    withCurrentValue,
    rememberValues,
    syncCurrentValues,
    setPlatforms,
  }
}
