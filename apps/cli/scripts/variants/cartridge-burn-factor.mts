// #27: the burn coefficient factor of apps/cli/src/burn-factor.ts per cartridge with at least 30 training rows, shrunk by n / (n + 30)
import { type InteriorLoad, interior } from '@rangefoundry/ballistics'
import { fewestRows } from '../../src/before-after.ts'
import { burnFactorOf, fewestFactorRows, shrinkageRows } from '../../src/burn-factor.ts'
import { factsOf, type Outcome } from '../../src/evaluate.ts'
import { percentile } from '../../src/stats.ts'
import type { Variant } from '../variant-harness.mts'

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

export const variant: Variant = {
  part: 'burn-coefficient',
  parameters: { fewestRows: fewestFactorRows, shrinkRows: shrinkageRows },
  perCartridge: true,
  interior,
  fit(kept, records) {
    const byCartridge = new Map<string, Outcome[]>()
    for (const o of kept) byCartridge.set(o.row.cartridge, [...(byCartridge.get(o.row.cartridge) ?? []), o])
    const factors = new Map<string, number>()
    let outOfRange = 0
    for (const [cartridge, used] of byCartridge) {
      const fit = burnFactorOf(used, records, interior)
      if (fit.factor !== undefined) factors.set(cartridge, fit.factor)
      else if (fit.reason === 'outOfRange') outOfRange++
    }
    const applied = [...factors.values()]
    return {
      interior: (load, options) => {
        const k = factors.get(factsOf(load)?.cartridge ?? '')
        return interior(k === undefined ? load : withFactor(load, k), options)
      },
      summary: {
        cartridges: factors.size,
        outOfRange,
        ...(applied.length < fewestRows
          ? { median: null, least: null, largest: null }
          : { median: percentile(applied, 0.5) ?? null, least: Math.min(...applied), largest: Math.max(...applied) }),
      },
    }
  },
}
