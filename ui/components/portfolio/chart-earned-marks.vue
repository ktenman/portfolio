<template>
  <div class="absolute inset-y-0 right-0" :style="{ width: `${MARKS_WIDTH}px` }">
    <template v-for="mark in marks" :key="mark.key">
      <span
        class="absolute w-0.5"
        :class="mark.line"
        data-testid="mark-part"
        :style="{ left: `${mark.left}px`, top: `${mark.top}px`, height: `${mark.height}px` }"
      />
      <span
        class="absolute left-[22px] -translate-y-1/2 text-base leading-tight whitespace-nowrap"
        :class="mark.tone"
        data-testid="mark-words"
        :style="{ top: `${mark.words}px` }"
      >
        {{ mark.text }}
        <span v-if="mark.key === 'added'" class="block text-2xs font-medium text-ink">
          {{ formatCurrencyWithSign(mark.amount, 'EUR') }}
        </span>
      </span>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { MARKS_WIDTH, yOfAmount, type ChartFrame } from '../../services/chart-frame'
import { formatCurrencyWithSign, getGainLossClass } from '../../utils/formatters'

const props = defineProps<{
  frame: ChartFrame
  value: number
  without: number
  added: number
}>()

const PART_LEFT = 11
const BESIDE = 5
const GAP = 2
const MIN_HEIGHT = 2
const WORDS_APART = 32

const marks = computed(() => {
  const earned = Number((props.value - props.without).toFixed(2))
  const { added } = props
  const dashed = yOfAmount(props.frame, props.without)
  const valueY = yOfAmount(props.frame, props.value)
  const openingY = yOfAmount(props.frame, props.without - added)
  const overlap = (valueY - dashed) * (openingY - dashed) > 0

  const part = (edge: number) => {
    const near = overlap ? dashed : dashed + Math.sign(edge - dashed) * GAP
    const top = Math.min(edge, near)
    const height = Math.max(Math.abs(edge - near), MIN_HEIGHT)
    return { top, height, words: top + height / 2 }
  }
  const [first, second] = [part(valueY), part(openingY)]
  const distance = second.words - first.words
  const push = Math.max(WORDS_APART - Math.abs(distance), 0) / (distance < 0 ? -2 : 2)
  const apart = earned && added ? push : 0

  return [
    {
      key: 'earned',
      ...first,
      words: first.words - apart,
      left: PART_LEFT,
      amount: earned,
      text: earned > 0 ? 'You earned' : 'You lost',
      tone: ['font-[550]', getGainLossClass(earned)],
      line: earned > 0 ? 'bg-gain' : 'bg-loss',
    },
    {
      key: 'added',
      ...second,
      words: second.words + apart,
      left: overlap ? PART_LEFT + BESIDE : PART_LEFT,
      amount: added,
      text: added > 0 ? 'You added' : 'You took out',
      tone: 'text-ink-soft',
      line: 'bg-ink-faint',
    },
  ].filter(({ amount }) => amount)
})
</script>
