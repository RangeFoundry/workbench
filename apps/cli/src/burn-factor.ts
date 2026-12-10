import { bisect } from '@rangefoundry/statistics'
import { type InteriorModel, outcomes } from './evaluate.ts'
import { isUsed } from './metrics.ts'
import type { Records } from './records.ts'
import type { Row } from './rows.ts'
import { splits } from './split.ts'

/** Fewest used rows a cartridge's factor is fitted on; fixed before any result on measured rows. */
export const fewestFactorRows = 20

/** Rows of weight of the factor 1: a fitted log factor on n rows is shrunk by n / (n + this); fixed before any result on measured rows. */
export const shrinkageRows = 20

/** The log factors searched: 0.5 to 2. */
const searched = [Math.log(0.5), Math.log(2)] as const

/** `records` with the burn coefficient of each powder that has interior parameters times `factor`. */
export function withBurnFactor(records: Records, factor: number): Records {
  const powders = new Map(records.powders)
  for (const [id, p] of records.powders)
    if (p.interior)
      powders.set(id, {
        ...p,
        interior: { ...p.interior, vivacity: { ...p.interior.vivacity, value: p.interior.vivacity.value * factor } },
      })
  return { ...records, powders }
}

/** The used rows of `rows` (an estimated capacity not used) at `factor` and the mean of ln(model velocity / printed velocity) over them, NaN without one. */
function meanLogError(rows: readonly Row[], records: Records, model: InteriorModel, factor: number) {
  const used = outcomes(rows, withBurnFactor(records, factor), model, splits)
    .filter(isUsed)
    .filter((o) => !o.estimatedCapacity)
  const sum = used.reduce((s, o) => s + Math.log(o.prediction.velocity / o.row.velocity), 0)
  return { rows: used.length, mean: sum / used.length }
}

/** The burn coefficient factor of one cartridge from `rows` of it: the factor at which the mean log velocity error of its rows is 0, its log shrunk toward 0 by n / (n + {@link shrinkageRows}) over its n used rows at factor 1; `tooFewRows` under {@link fewestFactorRows} such rows, `outOfRange` where the factor lies outside 0.5 to 2. */
export function cartridgeBurnFactor(rows: readonly Row[], records: Records, model: InteriorModel) {
  const at = (logFactor: number) => meanLogError(rows, records, model, Math.exp(logFactor)).mean
  const n = meanLogError(rows, records, model, 1).rows
  if (n < fewestFactorRows) return { rows: n, reason: 'tooFewRows' as const }
  const [low, high] = searched
  // a faster burn gives a higher velocity, so the mean error rises with the factor
  if (!(at(low) <= 0 && at(high) >= 0)) return { rows: n, reason: 'outOfRange' as const }
  const fitted = bisect((x) => at(x) < 0, searched, 30, true)
  return { rows: n, factor: Math.exp((n / (n + shrinkageRows)) * fitted) }
}
