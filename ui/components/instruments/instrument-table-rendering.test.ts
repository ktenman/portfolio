import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import InstrumentTable from './instrument-table.vue'
import { TimeRange } from '../../models/generated/domain-models'
import { createInstrumentDto } from '../../tests/fixtures'
import { onNarrowScreen } from '../../tests/test-utils'

const animateTotals = async (footer: string) => {
  const updated = vi.fn()
  const wrapper = mount(InstrumentTable, {
    props: {
      instruments: [createInstrumentDto({ currentValue: 1000 })],
      portfolioXirr: 0.125,
      selectedPeriod: TimeRange.ONE_DAY,
    },
    global: {
      mixins: [
        {
          updated() {
            updated(this.$options.__name)
          },
        },
      ],
    },
  })
  await wrapper.setProps({ instruments: [createInstrumentDto({ currentValue: 2000 })] })
  await vi.advanceTimersByTimeAsync(100)
  updated.mockClear()
  const before = wrapper.find(footer).text()
  await vi.advanceTimersByTimeAsync(500)
  return {
    isAnimating: wrapper.find(footer).text() !== before,
    redrawn: updated.mock.calls.flat(),
  }
}

describe('InstrumentTable while its totals animate', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('should redraw the table footer without the rows', async () => {
    const { isAnimating, redrawn } = await animateTotals('.table-footer-totals')

    expect([isAnimating, redrawn.includes('data-table')]).toEqual([true, false])
  })

  it('should redraw the phone totals without the cards', async () => {
    onNarrowScreen()

    const { isAnimating, redrawn } = await animateTotals('.mobile-totals-card')

    expect([isAnimating, redrawn.includes('data-table')]).toEqual([true, false])
  })
})
