export const CHANGE_STEPS = [0.05, 0.3, 0.75, 1.5]
export const FLAT_HINT = `under ±${CHANGE_STEPS[0]}%`

const GAIN_STEPS = ['flat', 'gain-1', 'gain-2', 'gain-3', 'gain-4'] as const
const LOSS_STEPS = ['flat', 'loss-1', 'loss-2', 'loss-3', 'loss-4'] as const

export type ChangeStep = (typeof GAIN_STEPS)[number] | (typeof LOSS_STEPS)[number]

export const STEP_CLASSES: Record<ChangeStep, string> = {
  'loss-4': 'bg-loss text-surface',
  'loss-3': 'bg-loss-step-3 text-ink',
  'loss-2': 'bg-loss-step-2 text-ink',
  'loss-1': 'bg-loss-step-1 text-ink',
  flat: 'bg-change-flat text-ink',
  'gain-1': 'bg-gain-step-1 text-ink',
  'gain-2': 'bg-gain-step-2 text-ink',
  'gain-3': 'bg-gain-step-3 text-ink',
  'gain-4': 'bg-gain text-surface',
}

export const stepFor = (percent: number, steps: number[], decimals: number): ChangeStep => {
  const printed = Number(Math.abs(percent).toFixed(decimals))
  const reached = steps.filter(step => printed >= step).length
  return (percent > 0 ? GAIN_STEPS : LOSS_STEPS)[reached]
}

export const countOf = (counted: { step: ChangeStep }[], side: 'gain' | 'loss' | 'flat'): number =>
  counted.filter(day => day.step.startsWith(side)).length
