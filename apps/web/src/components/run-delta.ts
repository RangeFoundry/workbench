import { formatQuantity, type UnitSystem } from '../lib/units.ts'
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

/** The baseline at step `i`, or its only step when it ran no ladder; none where it has no such step. */
export function baselineStep(baseline: Ok | undefined, i: number) {
  const at = baseline?.steps.length === 1 ? 0 : i
  return baseline?.steps[at]?.body ? atStep(baseline, at) : undefined
}

/** The signed change of `q` from `before` to `ok` with its unit, undefined when it shows as no change. */
export function keyDelta(q: KeyQuantity, ok: Ok, before: Ok | undefined, system: UnitSystem) {
  if (!before) return
  const [now, was] = [keyValue[q](ok), keyValue[q](before)]
  if (formatQuantity(q, system, now) === formatQuantity(q, system, was)) return
  const sign = now > was ? '+' : '−'
  return `${sign}${formatQuantity(q, system, Math.abs(now - was))} ${system[q].symbol}`
}
