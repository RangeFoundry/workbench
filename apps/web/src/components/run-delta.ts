import { formatQuantity, type Quantity, type UnitSystem } from '../lib/units.ts'
import { mainStep } from '../lib/workbench.ts'
import { atStep, type Outcome } from './workbench-outcome.ts'

type Ok = Extract<Outcome, { kind: 'ok' }>
/** The key readouts, in their order. */
export const keyQuantities = ['pressure', 'velocity', 'energy'] as const
type KeyQuantity = (typeof keyQuantities)[number]

const keyValue: Record<KeyQuantity, (ok: Ok) => number> = {
  pressure: (ok) => ok.body.pressureRange.nominalPressure,
  velocity: (ok) => ok.body.result.muzzleVelocity,
  energy: (ok) => ok.body.result.muzzleEnergy,
}

/** The baseline's step that `ok` is compared with: the same step of a ladder as long, else the step as entered; none where that step failed. */
export function baselineStep(baseline: Ok | undefined, ok: Ok) {
  if (!baseline) return
  const at =
    baseline.steps.length === ok.steps.length
      ? ok.selected
      : mainStep(baseline.steps.length, baseline.direction)
  return baseline.steps[at]?.body ? atStep(baseline, at) : undefined
}

/** The signed change of `q` from `before` to `ok` with its unit, undefined when it shows as no change. */
export function keyDelta(q: KeyQuantity, ok: Ok, before: Ok | undefined, system: UnitSystem) {
  return before && signedDelta(q, keyValue[q](ok), keyValue[q](before), system)
}

/** The signed change from `was` to `now`, SI, in the unit of `q` with its symbol; undefined when it shows as no change. */
export function signedDelta(q: Quantity, now: number, was: number, system: UnitSystem) {
  if (formatQuantity(q, system, now) === formatQuantity(q, system, was)) return
  const sign = now > was ? '+' : '−'
  return `${sign}${formatQuantity(q, system, Math.abs(now - was))} ${system[q].symbol}`
}
