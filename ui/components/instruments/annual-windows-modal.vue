<template>
  <return-windows-modal
    v-model:open="open"
    modal-id="annualWindowsModal"
    title="Buy-and-hold annualized return"
    column="Annualized return"
    failure="Failed to load annual windows"
    :request="portfolioSummaryService.getAnnualWindows"
    :platforms="platforms"
  >
    Synthetic buy-and-hold using current shares × historical close price at window start vs current
    value. Real transactions during the window are ignored. "Since" clamps to the earliest available
    price when history is shorter than the window.
  </return-windows-modal>
</template>

<script setup lang="ts">
import ReturnWindowsModal from './return-windows-modal.vue'
import { portfolioSummaryService } from '../../services/api'

defineProps<{ platforms?: string[] }>()
const open = defineModel<boolean>('open', { required: true })
</script>
