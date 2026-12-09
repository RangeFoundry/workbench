import { type InteriorLoad, interior, rampAtJump } from '@rangefoundry/ballistics'
import { nth } from '@rangefoundry/statistics'
import { factsOf, type InteriorModel, type LoadFacts } from '../src/evaluate.ts'

/** Resistance profile points, m and Pa. */
type Profile = readonly { travel: number; pressure: number }[]

/** The core model on each load with its bore resistance from `change`; a load without facts runs as it is. */
export const freeRun =
  (change: (load: InteriorLoad, facts: LoadFacts) => InteriorLoad['resistance']): InteriorModel =>
  (load, options) => {
    const facts = factsOf(load)
    return interior(facts ? { ...load, resistance: change(load, facts) } : load, options)
  }

/** Gap between the two points of a step of a summed profile, m: the core profile needs rising travels. */
const step = 1e-9

/** The value of `p` just before (`left`) or at and after `x`, 0 outside its points. */
function valueAt(p: Profile, x: number, left: boolean) {
  const first = p[0]
  const last = p.at(-1)
  if (!first || !last || (left ? x <= first.travel || x > last.travel : x < first.travel || x >= last.travel)) return 0
  const i = p.findIndex((q) => q.travel >= x)
  const b = nth(p, i)
  if (b.travel === x && !left) return b.pressure
  const a = nth(p, i - 1)
  return a.pressure + ((b.pressure - a.pressure) * (x - a.travel)) / (b.travel - a.travel)
}

/** The sum of two resistance profiles, each 0 outside its points, as one profile with a step where either starts or ends off 0. */
export function summed(a: Profile, b: Profile): Profile {
  const travels = [...new Set([...a, ...b].map((p) => p.travel))].toSorted((x, y) => x - y)
  const out: { travel: number; pressure: number }[] = []
  for (const x of travels) {
    const left = valueAt(a, x, true) + valueAt(b, x, true)
    const right = valueAt(a, x, false) + valueAt(b, x, false)
    const previous = out.at(-1)?.travel ?? -1
    if (left !== right && x - step > previous && x - step >= 0) out.push({ travel: x - step, pressure: left })
    out.push({ travel: x, pressure: right })
  }
  return out
}

/** The record ramp moved to the jump with the shot-start resistance, its first pressure, held from travel 0 to the jump (#26 b); as {@link rampAtJump} without a jump above 0. */
export function startForce(
  resistance: InteriorLoad['resistance'],
  jump: number | undefined,
): InteriorLoad['resistance'] {
  const first = resistance?.engraving?.[0]
  const moved = rampAtJump(resistance, jump)
  if (!first || !moved?.engraving || jump === undefined || jump <= 0) return moved
  return { ...moved, engraving: [{ travel: 0, pressure: first.pressure }, ...moved.engraving] }
}

/** Friction stress of a case neck on the bullet, Pa: ChamberSim-Reloaded's adopted rifle value (docs/SOLVER.md, unverified). */
export const neckStress = 1.67e6

/** {@link startForce} plus a case-neck friction tau pi D (d - x) / A over the seating depth d, as ChamberSim-Reloaded adopted it (docs/SOLVER.md, "Free run with case-neck friction"); D is the cartridge's G1, else the bore diameter; no neck term without a depth. */
export function neckFriction(load: InteriorLoad, facts: LoadFacts): InteriorLoad['resistance'] {
  const base = startForce(load.resistance, facts.jump)
  if (!(facts.depth > 0)) return base
  const diameter = facts.bulletDiameter ?? load.chamber.boreDiameter
  const start = (neckStress * Math.PI * diameter * facts.depth) / load.chamber.boreArea
  const neck = [
    { travel: 0, pressure: start },
    { travel: facts.depth, pressure: 0 },
  ]
  return { ...base, engraving: summed(base?.engraving ?? [], neck) }
}
