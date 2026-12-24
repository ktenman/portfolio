<template>
  <input
    ref="field"
    v-model="typed"
    type="number"
    min="0"
    @change.capture.stop
    @blur="showStored"
    @wheel="blurOnWheel"
  />
</template>

<script lang="ts" setup>
import { computed, useTemplateRef } from 'vue'
import { blurOnWheel } from '../../utils/dom'

const stored = defineModel<number>({ required: true })
const field = useTemplateRef<HTMLInputElement>('field')

const typed = computed({
  get: () => stored.value,
  set: value => {
    const { badInput, rangeUnderflow } = field.value!.validity
    if (!badInput && !rangeUnderflow) stored.value = value || 0
  },
})

const showStored = () => {
  if (!field.value || field.value === document.activeElement) return
  field.value.value = String(stored.value)
}
</script>
