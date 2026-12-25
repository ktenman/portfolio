import { computed } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { transactionsService } from '../services/api'
import { REFETCH_INTERVALS, STALE_TIME } from '../constants'

export function useTransactionPlatforms() {
  const { data, isPending } = useQuery({
    queryKey: ['transaction-platforms'],
    queryFn: () => transactionsService.getPlatforms(),
    staleTime: STALE_TIME,
    refetchInterval: REFETCH_INTERVALS.PLATFORMS,
  })
  const availablePlatforms = computed(() => data.value ?? [])
  return { availablePlatforms, isPending }
}
