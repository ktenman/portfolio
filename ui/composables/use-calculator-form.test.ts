import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import { enableAutoUnmount, flushPromises, mount, shallowMount } from '@vue/test-utils'
import { useCalculator } from './use-calculator'
import { recallSettings, SETTINGS, writeLocal } from './use-setting'
import Calculator from '../components/calculator.vue'
import {
  SettingName,
  type CalculationResult,
  type UserPreferenceDto,
} from '../models/generated/domain-models'
import { preferencesService } from '../services/api'
import { calculateProjection } from '../services/portfolio-growth-calculator'
import { deferred } from '../tests/test-utils'

const calculation = ref<CalculationResult | null>(null)
const refetch = vi.fn()

vi.mock('../services/api')
vi.mock('./use-confirm', () => ({ useConfirm: () => ({ confirm: vi.fn() }) }))
vi.mock('@tanstack/vue-query', () => ({
  useQuery: () => ({ data: calculation, isLoading: ref(false), refetch }),
}))

const setupCalculator = async () => {
  let calculator!: ReturnType<typeof useCalculator>
  mount({
    setup() {
      calculator = useCalculator()
      return () => null
    },
  })
  await nextTick()
  return calculator
}

enableAutoUnmount(afterEach)

describe('the saved calculator form', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    localStorage.clear()
    calculation.value = null
    refetch.mockResolvedValue({ data: undefined })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('should save the form once typing stops', async () => {
    const wrapper = shallowMount(Calculator)

    await wrapper.find('#years').setValue('1')
    await wrapper.find('#years').setValue('12')
    await vi.advanceTimersByTimeAsync(300)

    expect(vi.mocked(preferencesService.saveSetting).mock.calls).toEqual([
      [
        SettingName.CALCULATOR,
        {
          initialWorth: 0,
          monthlyInvestment: 585,
          yearlyGrowthRate: 5,
          annualReturnRate: 7,
          years: 12,
          taxRate: 22,
        },
      ],
    ])
  })

  it('should recalculate 300 ms after typing stops', async () => {
    const wrapper = shallowMount(Calculator)

    await wrapper.find('#years').setValue('12')
    await vi.advanceTimersByTimeAsync(300)

    expect(wrapper.getComponent({ name: 'DataTable' }).props('items')).toHaveLength(12)
  })

  it('should project with the median as soon as it arrives', async () => {
    const calculator = await setupCalculator()

    calculation.value = { cashFlows: [], median: 11.5, average: 12.5 }
    await nextTick()

    expect(calculator.yearSummary.value).toEqual(
      calculateProjection({ ...SETTINGS.CALCULATOR.fallback, annualReturnRate: 11.5 }).yearSummaries
    )
  })

  it('should leave a number as typed once it is saved', async () => {
    localStorage.setItem('calculator-form', '{"taxRate":10}')
    const field = shallowMount(Calculator).find<HTMLInputElement>('#yearlyGrowthRate')
    await nextTick()

    field.element.value = '05'
    await field.trigger('input')
    await vi.advanceTimersByTimeAsync(300)

    expect(field.element.value).toBe('05')
  })

  it('should leave a number as typed when the projection changes', async () => {
    const field = shallowMount(Calculator).find<HTMLInputElement>('#yearlyGrowthRate')
    await field.setValue('4')
    await vi.advanceTimersByTimeAsync(200)

    field.element.value = '04'
    await field.trigger('input')
    await vi.advanceTimersByTimeAsync(300)

    expect(field.element.value).toBe('04')
  })

  it('should leave a number as typed when the median arrives', async () => {
    const field = shallowMount(Calculator).find<HTMLInputElement>('#yearlyGrowthRate')
    await field.setValue('4')
    await vi.advanceTimersByTimeAsync(1000)
    field.element.value = '04'
    await field.trigger('input')

    calculation.value = { cashFlows: [], median: 11.5, average: 12.5 }
    await nextTick()

    expect(field.element.value).toBe('04')
  })

  it('should save an edit at once when the page closes', async () => {
    const wrapper = shallowMount(Calculator)
    await wrapper.find('#years').setValue('12')

    window.dispatchEvent(new Event('pagehide'))

    expect(JSON.parse(localStorage.getItem('calculator-form') ?? '{}').years).toBe(12)
  })

  it('should save the form after a reset', async () => {
    refetch.mockResolvedValue({ data: { cashFlows: [], median: 13, average: 14 } })
    const calculator = await setupCalculator()

    await calculator.resetCalculator()
    await flushPromises()

    expect(vi.mocked(preferencesService.saveSetting).mock.calls).toEqual([
      [
        SettingName.CALCULATOR,
        {
          initialWorth: 0,
          monthlyInvestment: 585,
          yearlyGrowthRate: 5,
          annualReturnRate: 13,
          years: 30,
          taxRate: 22,
        },
      ],
    ])
  })

  it('should not save a return rate it filled in itself', async () => {
    shallowMount(Calculator)

    calculation.value = { cashFlows: [], median: 11.5, average: 12.5 }
    await vi.advanceTimersByTimeAsync(300)
    window.dispatchEvent(new Event('pagehide'))
    await flushPromises()

    expect([
      localStorage.getItem('calculator-form'),
      vi.mocked(preferencesService.saveSetting).mock.calls,
    ]).toEqual([null, []])
  })

  it('should fill in the return rate when the calculation is already loaded', async () => {
    calculation.value = { cashFlows: [], median: 11.5, average: 12.5 }

    const calculator = await setupCalculator()

    expect(calculator.form.value.annualReturnRate).toBe(11.5)
  })

  it('should fill in a field that an older saved form lacks', async () => {
    localStorage.setItem('calculator-form', '{"initialWorth":1000,"years":2}')

    const calculator = await setupCalculator()

    expect(calculator.form.value).toEqual({
      initialWorth: 1000,
      monthlyInvestment: 585,
      yearlyGrowthRate: 5,
      annualReturnRate: 7,
      years: 2,
      taxRate: 22,
    })
  })

  it('should fill in a field that a form recalled from the account lacks', async () => {
    localStorage.setItem('calculator-form', '{"taxRate":30}')
    const calculator = await setupCalculator()

    writeLocal(SettingName.CALCULATOR, { years: 12 })
    await nextTick()

    expect(calculator.form.value).toEqual({
      initialWorth: 0,
      monthlyInvestment: 585,
      yearlyGrowthRate: 5,
      annualReturnRate: 7,
      years: 12,
      taxRate: 22,
    })
  })

  it.each([
    ['initialWorth', 600],
    ['monthlyInvestment', 1000],
  ])('should count a blank %s as zero', async (field, invested) => {
    localStorage.setItem(
      'calculator-form',
      '{"initialWorth":1000,"monthlyInvestment":50,"yearlyGrowthRate":0,"annualReturnRate":5,"years":1,"taxRate":0}'
    )
    const wrapper = shallowMount(Calculator)

    await wrapper.find(`#${field}`).setValue('')
    await vi.advanceTimersByTimeAsync(300)

    expect(wrapper.getComponent({ name: 'DataTable' }).props('items')[0].totalInvested).toBe(
      invested
    )
  })

  it('should show a form recalled from the account', async () => {
    const calculator = await setupCalculator()

    writeLocal(SettingName.CALCULATOR, { ...calculator.form.value, years: 12 })
    await nextTick()

    expect(calculator.form.value.years).toBe(12)
  })

  it('should fill in the median when a default form replaces the shown one', async () => {
    localStorage.setItem('calculator-form', '{"annualReturnRate":9}')
    calculation.value = { cashFlows: [], median: 11.5, average: 12.5 }
    const calculator = await setupCalculator()

    writeLocal(SettingName.CALCULATOR, undefined)
    await nextTick()

    expect(calculator.form.value.annualReturnRate).toBe(11.5)
  })

  it('should fill in a median that arrives after a default form', async () => {
    localStorage.setItem('calculator-form', '{"annualReturnRate":9}')
    const calculator = await setupCalculator()
    writeLocal(SettingName.CALCULATOR, undefined)
    await nextTick()

    calculation.value = { cashFlows: [], median: 11.5, average: 12.5 }
    await nextTick()

    expect(calculator.form.value.annualReturnRate).toBe(11.5)
  })

  it('should fill in a median that arrives after a reset', async () => {
    const calculator = await setupCalculator()
    calculator.form.value.annualReturnRate = 9
    calculator.edit('annualReturnRate')
    await calculator.resetCalculator()

    calculation.value = { cashFlows: [], median: 11.5, average: 12.5 }
    await nextTick()

    expect(calculator.form.value.annualReturnRate).toBe(11.5)
  })

  it('should fill in the median after another field is typed', async () => {
    const wrapper = shallowMount(Calculator)
    await wrapper.find('#years').setValue('12')

    calculation.value = { cashFlows: [], median: 11.5, average: 12.5 }
    await nextTick()

    expect(wrapper.find<HTMLInputElement>('#annualReturnRate').element.value).toBe('11.5')
  })

  it('should return to the first median after a reset', async () => {
    calculation.value = { cashFlows: [], median: 11.5, average: 12.5 }
    const calculator = await setupCalculator()
    calculation.value = { cashFlows: [], median: 20, average: 12.5 }
    await nextTick()

    await calculator.resetCalculator()

    expect(calculator.form.value.annualReturnRate).toBe(11.5)
  })

  it('should keep a typed 7% once it is saved', async () => {
    calculation.value = { cashFlows: [], median: 11.5, average: 12.5 }
    const wrapper = shallowMount(Calculator)

    await wrapper.find('#annualReturnRate').setValue('7')
    await vi.advanceTimersByTimeAsync(300)

    expect(wrapper.find<HTMLInputElement>('#annualReturnRate').element.value).toBe('7')
  })

  it('should keep a typed 7% when the median arrives later', async () => {
    const wrapper = shallowMount(Calculator)
    await wrapper.find('#annualReturnRate').setValue('7')

    calculation.value = { cashFlows: [], median: 11.5, average: 12.5 }
    await nextTick()

    expect(wrapper.find<HTMLInputElement>('#annualReturnRate').element.value).toBe('7')
  })

  it('should accept no edits until the saved settings arrive', async () => {
    const saved = deferred<UserPreferenceDto | null>()
    const wrapper = shallowMount(Calculator)
    const locked = () => wrapper.findAll('input[readonly]').length
    const recalled = recallSettings(saved.promise)
    await nextTick()
    const before = locked()

    saved.resolve(null)
    await recalled
    await nextTick()

    expect([before, locked()]).toEqual([6, 0])
  })

  it('should calculate with the saved return rate it shows', async () => {
    localStorage.setItem(
      'calculator-form',
      '{"initialWorth":1000,"monthlyInvestment":0,"yearlyGrowthRate":0,"annualReturnRate":5,"years":1,"taxRate":0}'
    )
    calculation.value = { cashFlows: [], median: 20, average: 20 }

    const calculator = await setupCalculator()

    expect(calculator.yearSummary.value[0].netWorth).toBeCloseTo(1050)
  })
})
