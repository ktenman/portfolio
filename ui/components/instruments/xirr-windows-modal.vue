<template>
  <return-windows-modal
    v-model:open="open"
    modal-id="xirrWindowsModal"
    title="Annualized return over time"
    column="Annualized XIRR"
    failure="Failed to load XIRR windows"
    :request="portfolioSummaryService.getXirrWindows"
    :platforms="platforms"
  >
    Synthetic open at window start (portfolio value), real cash flows during the window, synthetic
    close today. Rows show "—" when the window predates your earliest portfolio snapshot.
  </return-windows-modal>
</template>

<script setup lang="ts">
import ReturnWindowsModal from './return-windows-modal.vue'
import { portfolioSummaryService } from '../../services/api'

defineProps<{ platforms?: string[] }>()
const open = defineModel<boolean>('open', { required: true })
</script>
