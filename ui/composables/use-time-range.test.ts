import { describe, it, expect, beforeEach, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import {
  describeRange,
  joinRange,
  splitRange,
  TIME_RANGES,
  useChartRange,
  usePriceChangePeriod,
} from './use-time-range'
import { SettingName, TimeRange } from '../models/generated/domain-models'
import { preferencesService } from '../services/api'

vi.mock('../services/api', () => ({ preferencesService: { saveSetting: vi.fn() } }))

describe('useTimeRange', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('should expose every generated range in wire order', () => {
    expect(TIME_RANGES).toEqual([
      '1D',
      '2D',
      '3D',
      '4D',
      '5D',
      '6D',
      '1W',
      '2W',
      '3W',
      '4W',
      '5W',
      '6W',
      '1M',
      '2M',
      '3M',
      '4M',
      '5M',
      '6M',
      'YTD',
      '1Y',
      '2Y',
      '3Y',
      '4Y',
      '5Y',
      '6Y',
      'MAX',
    ])
  })

  it('should initialize the chart range with one month when localStorage is empty', () => {
    const selectedRange = useChartRange()

    expect(selectedRange.value).toBe(TimeRange.ONE_MONTH)
  })

  it('should initialize the chart range from localStorage when the stored range is valid', () => {
    localStorage.setItem('portfolio_summary_chart_range', TimeRange.MAX)

    const selectedRange = useChartRange()

    expect(selectedRange.value).toBe(TimeRange.MAX)
  })

  it('should fall back to one month when the stored chart range is unknown', () => {
    localStorage.setItem('portfolio_summary_chart_range', 'ülipikk')

    const selectedRange = useChartRange()

    expect(selectedRange.value).toBe(TimeRange.ONE_MONTH)
  })

  it('should persist the chart range to localStorage when changed', async () => {
    const selectedRange = useChartRange()

    selectedRange.value = TimeRange.YTD

    await flushPromises()

    expect(localStorage.getItem('portfolio_summary_chart_range')).toBe('YTD')
  })

  it('should heal the chart range when a storage event dispatches an unknown range', async () => {
    const selectedRange = useChartRange()

    window.dispatchEvent(
      new StorageEvent('storage', {
        key: 'portfolio_summary_chart_range',
        newValue: 'そんな範囲はない',
        storageArea: localStorage,
      })
    )

    await flushPromises()

    expect(selectedRange.value).toBe(TimeRange.ONE_MONTH)
  })

  it('should initialize the price change period with one day when localStorage is empty', () => {
    const selectedPeriod = usePriceChangePeriod()

    expect(selectedPeriod.value).toBe(TimeRange.ONE_DAY)
  })

  it('should initialize the price change period from localStorage when the stored period is valid', () => {
    localStorage.setItem('portfolio_price_change_period', TimeRange.ONE_WEEK)

    const selectedPeriod = usePriceChangePeriod()

    expect(selectedPeriod.value).toBe(TimeRange.ONE_WEEK)
  })

  it('should fall back to one day when the stored price change period is unknown', () => {
    localStorage.setItem('portfolio_price_change_period', 'invalid')

    const selectedPeriod = usePriceChangePeriod()

    expect(selectedPeriod.value).toBe(TimeRange.ONE_DAY)
  })

  it('should persist the price change period to localStorage when changed', async () => {
    const selectedPeriod = usePriceChangePeriod()

    selectedPeriod.value = TimeRange.FIVE_YEARS

    await flushPromises()

    expect(localStorage.getItem('portfolio_price_change_period')).toBe('5Y')
  })

  it('should keep the chart range and the price change period independent', () => {
    const selectedRange = useChartRange()
    const selectedPeriod = usePriceChangePeriod()

    selectedRange.value = TimeRange.THREE_YEARS

    expect(selectedPeriod.value).toBe(TimeRange.ONE_DAY)
  })

  it.each([
    [SettingName.SUMMARY_CHART_RANGE, useChartRange],
    [SettingName.PRICE_CHANGE_PERIOD, usePriceChangePeriod],
  ])('should save a chosen %s', async (name, useRange) => {
    useRange().value = TimeRange.TWO_YEARS

    await flushPromises()

    expect(preferencesService.saveSetting).toHaveBeenCalledWith(name, TimeRange.TWO_YEARS)
  })

  it('should split a range into its unit and length', () => {
    expect(splitRange(TimeRange.SIX_YEARS)).toEqual({ unit: 'Y', length: 6 })
  })

  it('should split nothing out of the year to date range', () => {
    expect(splitRange(TimeRange.YTD)).toBeNull()
  })

  it('should split nothing out of the max range', () => {
    expect(splitRange(TimeRange.MAX)).toBeNull()
  })

  it('should join a unit and a length into a range', () => {
    expect(joinRange('W', 4)).toBe(TimeRange.FOUR_WEEKS)
  })

  it('should describe a range of several years', () => {
    expect(describeRange(TimeRange.SIX_YEARS)).toBe('in the past 6 years')
  })

  it('should describe a range of one week in the singular', () => {
    expect(describeRange(TimeRange.ONE_WEEK)).toBe('in the past week')
  })

  it('should describe a range of several days', () => {
    expect(describeRange(TimeRange.THREE_DAYS)).toBe('in the past 3 days')
  })

  it('should describe the year to date range from the first of January', () => {
    expect(describeRange(TimeRange.YTD)).toBe('since 1 January')
  })

  it('should describe the max range from the first buy', () => {
    expect(describeRange(TimeRange.MAX)).toBe('since the first buy')
  })
})
