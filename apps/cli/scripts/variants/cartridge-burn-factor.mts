// #27: a factor per cartridge on the burn coefficient, for cartridges with enough training rows, shrunk toward 1
import { type InteriorLoad, interior } from '@rangefoundry/ballistics'
import { bisect } from '@rangefoundry/statistics'
import { factsOf, loadOf, type Outcome } from '../../src/evaluate.ts'
import { isUsed } from '../../src/metrics.ts'
import type { Records } from '../../src/records.ts'
import { percentile } from '../../src/stats.ts'
import type { Variant } from '../variant-harness.mts'

/** Fewest used training rows of a cartridge for a factor, and the rows at which its weight n / (n + shrinkRows) is one half. */
const minRows = 30
const shrinkRows = 30

/** The bracket of the factor before shrinking. */
const bracket = [Math.log(0.5), Math.log(2)] as const

/** `load` with its burn coefficient (or vivacity) times `k`. */
function withFactor(load: InteriorLoad, k: number): InteriorLoad {
  const burn = load.propellant.burn
  return {
    ...load,
    propellant: {
      ...load.propellant,
      burn:
        burn.kind === 'vivacity'
          ? { ...burn, vivacity: burn.vivacity * k }
          : { ...burn, coefficient: burn.coefficient * k },
    },
  }
}

/** The mean ln of printed over model velocity of `points` at factor exp(`lnK`), over the runs the model gives. */
function meanLogRatio(points: readonly { load: InteriorLoad; velocity: number }[], lnK: number) {
  const logs = points.flatMap(({ load, velocity }) => {
    const r = interior(withFactor(load, Math.exp(lnK)))
    return r.valid && r.muzzleVelocity > 0 ? [Math.log(velocity / r.muzzleVelocity)] : []
  })
  return logs.length === 0 ? Number.NaN : logs.reduce((a, b) => a + b, 0) / logs.length
}

/** The load and printed velocity of each used outcome of `kept`, per cartridge. */
function pointsByCartridge(kept: readonly Outcome[], records: Records) {
  const byCartridge = new Map<string, { load: InteriorLoad; velocity: number }[]>()
  for (const o of kept.filter(isUsed)) {
    const load = loadOf(o.row, records)
    if (typeof load === 'string') continue
    byCartridge.set(o.row.cartridge, [...(byCartridge.get(o.row.cartridge) ?? []), { load, velocity: o.row.velocity }])
  }
  return byCartridge
}

export const variant: Variant = {
  part: 'burn-coefficient',
  parameters: { minRows, shrinkRows },
  perCartridge: true,
  interior,
  fit(kept, records) {
    const byCartridge = pointsByCartridge(kept, records)
    const factors = new Map<string, number>()
    let unresolved = 0
    for (const [cartridge, points] of byCartridge) {
      const n = points.length
      if (n < minRows) continue
      // the velocity rises with the burn coefficient, so the mean log ratio falls through 0 inside the bracket or not at all
      if (!(meanLogRatio(points, bracket[0]) > 0 && meanLogRatio(points, bracket[1]) < 0)) {
        unresolved++
        continue
      }
      const k = Math.exp(bisect((lnK) => meanLogRatio(points, lnK) > 0, bracket, 12, false))
      factors.set(cartridge, 1 + (n / (n + shrinkRows)) * (k - 1))
    }
    const applied = [...factors.values()]
    return {
      interior: (load, options) => {
        const k = factors.get(factsOf(load)?.cartridge ?? '')
        return interior(k === undefined ? load : withFactor(load, k), options)
      },
      summary: {
        cartridges: factors.size,
        unresolved,
        median: percentile(applied, 0.5) ?? null,
        least: applied.length === 0 ? null : Math.min(...applied),
        largest: applied.length === 0 ? null : Math.max(...applied),
      },
    }
  },
}
