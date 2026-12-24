import { ref, onMounted, onUnmounted } from 'vue'
import { useDebounceFn } from '@vueuse/core'
import { diversificationService } from '../services/api'
import type { CachedState } from '../components/diversification/types'
import { useToast } from './use-toast'

let lastSave = Promise.resolve()

export function useDiversificationConfig(getConfig: () => CachedState) {
  const toast = useToast()
  const saveFailed = ref(false)
  let lastChange = 0
  let savedChange = 0
  let isWaiting = false

  const saveToDatabase = async () => {
    isWaiting = false
    if (savedChange === lastChange) return
    const change = lastChange
    try {
      await diversificationService.saveConfig(getConfig())
      saveFailed.value = false
      savedChange = change
    } catch {
      saveFailed.value = true
    }
  }

  const debouncedSave = useDebounceFn(() => {
    if (isWaiting) return
    isWaiting = true
    lastSave = lastSave.then(saveToDatabase)
  }, 1000)

  const loadConfig = () => lastSave.then(diversificationService.getConfig)

  const markDirty = () => {
    lastChange++
    debouncedSave()
  }

  const handleBeforeUnload = (e: BeforeUnloadEvent) => {
    if (savedChange < lastChange) {
      e.preventDefault()
      e.returnValue = ''
    }
  }

  onMounted(() => window.addEventListener('beforeunload', handleBeforeUnload))
  onUnmounted(() => {
    debouncedSave.flush()
    lastSave.then(() => {
      window.removeEventListener('beforeunload', handleBeforeUnload)
      if (saveFailed.value) toast.error('Could not save the last change in Diversification')
    })
  })

  return {
    saveFailed,
    markDirty,
    loadConfig,
  }
}
