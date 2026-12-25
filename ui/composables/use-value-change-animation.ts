import { ref, watch, type Ref } from 'vue'
import type { InstrumentDto } from '../models/generated/domain-models'

type ChangeDirection = 'increase' | 'decrease' | null
type FieldName =
  'currentPrice' | 'currentValue' | 'profit' | 'unrealizedProfit' | 'priceChangeAmount' | 'xirr'
type TotalsFieldName =
  'totalValue' | 'totalProfit' | 'totalUnrealizedProfit' | 'totalChangeAmount' | 'totalXirr'

interface ChangeState {
  [key: string]: {
    [field in FieldName]?: ChangeDirection
  }
}

type TotalsChangeState = Partial<Record<TotalsFieldName, ChangeDirection>>

interface TotalsValues {
  totalValue: number
  totalProfit: number
  totalUnrealizedProfit: number
  totalChangeAmount: number
  totalXirr: number
}

export function useValueChangeAnimation(instruments: Ref<InstrumentDto[]>) {
  const previousValues = ref<Map<number, Partial<Record<FieldName, number | null>>>>(new Map())
  const changeStates = ref<ChangeState[]>([])
  const previousTotals = ref<Partial<Record<TotalsFieldName, number>>>({})
  const totalsChangeStates = ref<TotalsChangeState[]>([])

  const show = <T extends object>(states: Ref<T[]>, state: T) => {
    if (Object.keys(state).length === 0) return
    states.value.unshift(state)
    setTimeout(() => states.value.pop(), 3000)
  }

  watch(
    instruments,
    newInstruments => {
      if (!newInstruments || newInstruments.length === 0) {
        return
      }

      const changeState: ChangeState = {}

      newInstruments.forEach(instrument => {
        if (!instrument.id) return

        const prev = previousValues.value.get(instrument.id)
        if (!prev) {
          previousValues.value.set(instrument.id, {
            currentPrice: instrument.currentPrice ?? null,
            currentValue: instrument.currentValue ?? null,
            profit: instrument.profit ?? null,
            unrealizedProfit: instrument.unrealizedProfit ?? null,
            priceChangeAmount: instrument.priceChangeAmount ?? null,
            xirr: instrument.xirr ?? null,
          })
          return
        }

        const changes: Partial<Record<FieldName, ChangeDirection>> = {}
        const fields: FieldName[] = [
          'currentPrice',
          'currentValue',
          'profit',
          'unrealizedProfit',
          'priceChangeAmount',
          'xirr',
        ]

        fields.forEach(field => {
          const oldValue = prev[field] ?? 0
          const newValue = instrument[field] ?? 0
          const threshold = field === 'xirr' ? 0.00001 : 0.001

          if (oldValue !== newValue && Math.abs(newValue - oldValue) > threshold) {
            changes[field] = newValue > oldValue ? 'increase' : 'decrease'
          }
        })

        if (Object.keys(changes).length > 0) {
          changeState[instrument.id] = changes
        }

        previousValues.value.set(instrument.id, {
          currentPrice: instrument.currentPrice ?? null,
          currentValue: instrument.currentValue ?? null,
          profit: instrument.profit ?? null,
          unrealizedProfit: instrument.unrealizedProfit ?? null,
          priceChangeAmount: instrument.priceChangeAmount ?? null,
          xirr: instrument.xirr ?? null,
        })
      })

      show(changeStates, changeState)
    },
    { deep: true }
  )

  const getChangeClass = (instrumentId: number | null | undefined, field: FieldName): string => {
    if (!instrumentId) return ''

    const state = changeStates.value.find(state => state[instrumentId]?.[field])
    const direction = state?.[instrumentId][field]
    if (!direction) return ''

    return direction === 'increase' ? 'value-increase' : 'value-decrease'
  }

  const trackTotalsChange = (totals: TotalsValues, snap = false) => {
    const fields: TotalsFieldName[] = [
      'totalValue',
      'totalProfit',
      'totalUnrealizedProfit',
      'totalChangeAmount',
      'totalXirr',
    ]

    const changes: TotalsChangeState = {}

    fields.forEach(field => {
      const oldValue = previousTotals.value[field] ?? 0
      const newValue = totals[field] ?? 0
      const threshold = field === 'totalXirr' ? 0.00001 : 0.001

      if (!snap && oldValue !== newValue && Math.abs(newValue - oldValue) > threshold) {
        changes[field] = newValue > oldValue ? 'increase' : 'decrease'
      }

      previousTotals.value[field] = newValue
    })

    show(totalsChangeStates, changes)
  }

  const getTotalsChangeClass = (field: TotalsFieldName): string => {
    const direction = totalsChangeStates.value.find(state => state[field])?.[field]
    if (!direction) return ''

    return direction === 'increase' ? 'value-increase' : 'value-decrease'
  }

  return {
    getChangeClass,
    trackTotalsChange,
    getTotalsChangeClass,
  }
}
