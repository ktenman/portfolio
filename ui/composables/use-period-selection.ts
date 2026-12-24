import { computed, ref, useId, useTemplateRef, watch, type Ref } from 'vue'
import { movePeriod, periodOn, samePeriodIn, type PeriodProfit } from '../services/period-profit'

export const usePeriodSelection = (model: Readonly<Ref<PeriodProfit | null | undefined>>) => {
  const key = ref('')
  const previewKey = ref<string | null>(null)
  const announcement = ref('')

  const period = computed(() => (model.value ? periodOn(model.value, key.value) : undefined))

  const preview = computed(() =>
    model.value && previewKey.value ? periodOn(model.value, previewKey.value) : undefined
  )

  watch(
    model,
    current => {
      if (current && !periodOn(current, key.value))
        key.value = current.periods[current.periods.length - 1].key
    },
    { immediate: true, flush: 'sync' }
  )

  const select = (next: string) => {
    previewKey.value = null
    const target = model.value && periodOn(model.value, next)
    if (!target || next === key.value) return
    key.value = next
    announcement.value = target.note ? `${target.name}. ${target.note}` : target.name
  }

  return { period, preview, previewKey, announcement, select }
}

const MOVES = new Map<string, (model: PeriodProfit, key: string) => string | null>([
  ['ArrowLeft', (model, key) => movePeriod(model, key, -1)],
  ['ArrowRight', (model, key) => movePeriod(model, key, 1)],
  ['ArrowUp', (model, key) => samePeriodIn(model, key, 1)],
  ['ArrowDown', (model, key) => samePeriodIn(model, key, -1)],
])

interface PeriodGridEmit {
  (event: 'select', key: string): void
  (event: 'preview', key: string | null): void
}

export const usePeriodGrid = (
  props: { model: PeriodProfit; selected: string; previewed: string | null },
  emit: PeriodGridEmit
) => {
  const grid = useTemplateRef<HTMLElement>('grid')
  const selectedId = useId()

  const cellOf = ({ key, name }: { key: string; name: string }) => {
    const selected = key === props.selected
    return {
      role: 'img',
      'aria-label': name,
      title: name,
      class: { selected, previewed: !selected && key === props.previewed },
      ...(selected && { id: selectedId, 'aria-current': 'true' as const }),
      onClick: () => {
        grid.value?.focus()
        emit('select', key)
      },
      onPointerenter: (event: PointerEvent) => {
        if (event.pointerType !== 'touch') emit('preview', key)
      },
    }
  }

  const onKeydown = (event: KeyboardEvent) => {
    const move = MOVES.get(event.key)
    if (!move || event.altKey || event.ctrlKey || event.metaKey) return
    event.preventDefault()
    const key = move(props.model, props.selected)
    if (key) emit('select', key)
  }

  return { selectedId, cellOf, onKeydown }
}
