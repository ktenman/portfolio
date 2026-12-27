import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import type { ChartFrame } from '../../services/chart-frame'
import ChartEarnedMarks from './chart-earned-marks.vue'

const FRAME: ChartFrame = {
  width: 1020,
  left: 50,
  right: 896,
  top: 28,
  bottom: 428,
  low: 0,
  high: 200000,
  axisY: 462,
  legendY: 484,
  legendRight: 480,
  xs: [50, 896],
  dates: ['2025-12-27', '2026-12-27'],
}

const mountMarks = (amounts: { value?: number; without?: number; added?: number } = {}) =>
  mount(ChartEarnedMarks, {
    props: { frame: FRAME, value: 150000, without: 128000, added: 44000, ...amounts },
  })

type Marks = ReturnType<typeof mountMarks>

const words = (marks: Marks) =>
  marks.findAll('[data-testid="mark-words"]').map(({ element }) => ({
    text: element.textContent.replace(/\s+/g, ' ').trim(),
    top: parseFloat((element as HTMLElement).style.top),
  }))

const parts = (marks: Marks) =>
  marks.findAll('[data-testid="mark-part"]').map(({ element }) => {
    const { left, top, height } = (element as HTMLElement).style
    return { left: parseFloat(left), top: parseFloat(top), height: parseFloat(height) }
  })

describe('ChartEarnedMarks', () => {
  it.each([
    ['what was earned and what was added', {}, ['You earned', 'You added €44,000.00']],
    ['a loss', { value: 120000 }, ['You lost', 'You added €44,000.00']],
    ['money taken out without a minus', { added: -5000 }, ['You earned', 'You took out €5,000.00']],
    ['no added part when nothing was added', { added: 0 }, ['You earned']],
    ['no earned part below a cent', { value: 128000.004 }, ['You added €44,000.00']],
  ])('should name %s', (_, amounts, texts) => {
    expect(words(mountMarks(amounts)).map(({ text }) => text)).toEqual(texts)
  })

  it('should stack what was earned on the added money down to where the range opened', () => {
    expect(parts(mountMarks())).toEqual([
      { left: 11, top: 128, height: 42 },
      { left: 11, top: 174, height: 86 },
    ])
  })

  it.each([
    ['a loss overlaps the added money', { value: 120000 }],
    ['earnings overlap money taken out', { added: -5000 }],
  ])('should stand the parts side by side when %s', (_, amounts) => {
    const [first, second] = parts(mountMarks(amounts))

    expect(second.left).toBeGreaterThan(first.left)
  })

  it('should keep a part inside the plot when the range opened below the scale', () => {
    const [, added] = parts(mountMarks({ added: 140000 }))

    expect(added.top + added.height).toBe(428)
  })

  it.each([
    ['two parts are small', { value: 128100, added: 150 }, 32],
    ['a loss reaches below the added money', { value: 120000, added: 2000 }, -32],
  ])('should keep the words apart when %s', (_, amounts, distance) => {
    const [earned, added] = words(mountMarks(amounts))

    expect(added.top - earned.top).toBeCloseTo(distance)
  })

  it('should keep a lone small part visible, its words beside its middle', () => {
    const marks = mountMarks({ value: 128100, added: 0 })

    expect([parts(marks), words(marks)[0].top]).toEqual([[{ left: 11, top: 170, height: 2 }], 171])
  })

  it.each([
    ['earned', 150000, 'text-gain', 'bg-gain'],
    ['lost', 120000, 'text-loss', 'bg-loss'],
  ])('should colour what was %s', (_, value, tone, line) => {
    const marks = mountMarks({ value })

    expect([
      marks.get('[data-testid="mark-words"]').classes(),
      marks.get('[data-testid="mark-part"]').classes(),
    ]).toEqual([expect.arrayContaining([tone]), expect.arrayContaining([line])])
  })

  it('should leave the words of two tall parts beside their middle', () => {
    expect(words(mountMarks()).map(({ top }) => top)).toEqual([149, 217])
  })
})
