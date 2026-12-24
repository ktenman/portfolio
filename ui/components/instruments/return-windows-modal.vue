<template>
  <modal-shell v-model:open="open" :modal-id="modalId" :title="title" centered>
    <AlertMessage v-if="error" variant="danger">{{ error }}</AlertMessage>
    <div v-else-if="windows">
      <table class="table table-sm mb-0">
        <thead>
          <tr>
            <th>Window</th>
            <th class="text-right">{{ column }}</th>
            <th class="hidden sm:table-cell text-right">Since</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in windows" :key="row.period">
            <td class="font-semibold">{{ row.period }}</td>
            <td class="text-right" :class="getGainLossClass(row.xirr ?? row.annualReturn)">
              {{ formatReturn(row.xirr ?? row.annualReturn) }}
            </td>
            <td class="hidden sm:table-cell text-right text-body-secondary">
              {{ row.fromDate ?? '—' }}
            </td>
          </tr>
        </tbody>
      </table>
      <p class="mt-4 mb-0 text-[0.875em] italic text-body-secondary"><slot /></p>
    </div>
    <div v-else class="text-center py-4">
      <SpinnerRing />
    </div>
    <template #footer>
      <AppButton variant="secondary" @click="open = false">Close</AppButton>
    </template>
  </modal-shell>
</template>

<script setup lang="ts">
import { ref, shallowRef, watch } from 'vue'
import ModalShell from '../shared/modal-shell.vue'
import AppButton from '../shared/app-button.vue'
import AlertMessage from '../shared/alert-message.vue'
import SpinnerRing from '../shared/spinner-ring.vue'
import { getGainLossClass } from '../../utils/formatters'
import type { AnnualWindowDto, XirrWindowDto } from '../../models/generated/domain-models'

type ReturnWindow = Partial<AnnualWindowDto & XirrWindowDto>

interface Props {
  modalId: string
  title: string
  column: string
  failure: string
  request: (platforms?: string[]) => Promise<{ windows: ReturnWindow[] }>
  platforms?: string[]
}

const props = defineProps<Props>()
const open = defineModel<boolean>('open', { required: true })

const windows = shallowRef<ReturnWindow[]>()
const error = ref('')

const platformsKey = () => [...(props.platforms ?? [])].sort().join()

let latestLoad = 0
let shownLoad = 0

const load = async () => {
  const turn = ++latestLoad
  const key = platformsKey()
  windows.value = undefined
  error.value = ''
  try {
    const answer = await props.request(props.platforms)
    if (key !== platformsKey() || turn < shownLoad) return
    shownLoad = turn
    windows.value = answer.windows
  } catch (err) {
    if (turn !== latestLoad) return
    error.value = (err instanceof Error && err.message) || props.failure
  }
}

watch(
  [open, platformsKey],
  () => {
    if (open.value) load()
  },
  { immediate: true }
)

const formatReturn = (value: number | null | undefined): string => {
  if (value === null || value === undefined) return '—'
  const sign = value >= 0 ? '+' : ''
  return `${sign}${(value * 100).toFixed(2)}%`
}
</script>
