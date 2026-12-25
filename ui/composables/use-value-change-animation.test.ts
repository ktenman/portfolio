import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { useValueChangeAnimation } from './use-value-change-animation'
import { createInstrumentDto } from '../tests/fixtures'

const totals = (totalValue: number, totalProfit = 0) => ({
  totalValue,
  totalProfit,
  totalUnrealizedProfit: 0,
  totalChangeAmount: 0,
  totalXirr: 0,
})

const track = async () => {
  const instruments = ref([createInstrumentDto({ id: 1 }), createInstrumentDto({ id: 2 })])
  const animation = useValueChangeAnimation(instruments)
  const quote = async (currentPrice: number, currentValue = 1000) => {
    instruments.value = [
      createInstrumentDto({ id: 1, currentPrice, currentValue }),
      createInstrumentDto({ id: 2, currentPrice, currentValue }),
    ]
    await nextTick()
  }
  await quote(100)
  return { ...animation, quote }
}

describe('useValueChangeAnimation', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it.each([
    ['a rise', 110, 'value-increase'],
    ['a fall', 90, 'value-decrease'],
    ['the same price', 100, ''],
  ])('should mark a price cell after %s', async (_, price, expected) => {
    const { quote, getChangeClass } = await track()

    await quote(price)

    expect(getChangeClass(2, 'currentPrice')).toBe(expected)
  })

  it('should clear a price cell after three seconds', async () => {
    const { quote, getChangeClass } = await track()
    await quote(110)

    vi.advanceTimersByTime(3000)

    expect(getChangeClass(1, 'currentPrice')).toBe('')
  })

  it('should show a price that changes again within three seconds for its full time', async () => {
    const { quote, getChangeClass } = await track()
    await quote(110)
    vi.advanceTimersByTime(2000)
    await quote(105)

    vi.advanceTimersByTime(2999)
    const running = getChangeClass(1, 'currentPrice')
    vi.advanceTimersByTime(1)

    expect([running, getChangeClass(1, 'currentPrice')]).toEqual(['value-decrease', ''])
  })

  it('should clear every cell of one update with a single timer', async () => {
    const { quote } = await track()

    await quote(110, 1100)

    expect(vi.getTimerCount()).toBe(1)
  })

  it('should show a total that changes again within three seconds for its full time', async () => {
    const { trackTotalsChange, getTotalsChangeClass } = await track()
    trackTotalsChange(totals(110))
    vi.advanceTimersByTime(2000)
    trackTotalsChange(totals(105))

    vi.advanceTimersByTime(2999)
    const running = getTotalsChangeClass('totalValue')
    vi.advanceTimersByTime(1)

    expect([running, getTotalsChangeClass('totalValue')]).toEqual(['value-decrease', ''])
  })

  it('should clear every total of one update with a single timer', async () => {
    const { trackTotalsChange } = await track()

    trackTotalsChange(totals(110, 10))

    expect(vi.getTimerCount()).toBe(1)
  })
})
