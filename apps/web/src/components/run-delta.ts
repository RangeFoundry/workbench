import { useState } from 'react'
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

/** The same step of the run before this one; none on the first run, after a switch to another load's result or where that run has no such step. */
export function useRunBefore(ok: Ok) {
  const [runs, setRuns] = useState<{ now: Ok; before: Ok | undefined; top: number }>({
    now: ok,
    before: undefined,
    top: ok.id,
  })
  let before = runs.before
  if (runs.now.id !== ok.id) {
    // run numbers count up across loads: one not above every number seen is a restored result
    before = ok.id > runs.top ? runs.now : undefined
    setRuns({ now: ok, before, top: Math.max(runs.top, ok.id) })
  }
  return before?.steps[ok.selected]?.body ? atStep(before, ok.selected) : undefined
}

/** The signed change of `q` from `before` to `ok` with its unit, undefined when it shows as no change. */
export function keyDelta(q: KeyQuantity, ok: Ok, before: Ok | undefined, system: UnitSystem) {
  if (!before) return
  const [now, was] = [keyValue[q](ok), keyValue[q](before)]
  if (formatQuantity(q, system, now) === formatQuantity(q, system, was)) return
  const sign = now > was ? '+' : '−'
  return `${sign}${formatQuantity(q, system, Math.abs(now - was))} ${system[q].symbol}`
}
