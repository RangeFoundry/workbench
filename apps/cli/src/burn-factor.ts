import { bisect } from '@rangefoundry/statistics'
import { type InteriorModel, type Outcome, outcomes, predict } from './evaluate.ts'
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

/** The mean of ln(model velocity / printed velocity) over the rows of `used` the model runs at `factor`, NaN where it runs none. */
function meanLogError(used: readonly Outcome[], records: Records, model: InteriorModel, factor: number) {
  const scaled = withBurnFactor(records, factor)
  const logs = used.flatMap((o) => {
    const p = predict(o.row, scaled, model)
    return 'velocity' in p ? [Math.log(p.velocity / o.row.velocity)] : []
  })
  return logs.reduce((s, x) => s + x, 0) / logs.length
}

/** The burn coefficient factor of one cartridge from `rows` of it: {@link burnFactorOf} of its used rows at factor 1 (an estimated capacity not used). */
export function cartridgeBurnFactor(rows: readonly Row[], records: Records, model: InteriorModel) {
  const used = outcomes(rows, records, model, splits)
    .filter(isUsed)
    .filter((o) => !o.estimatedCapacity)
  return burnFactorOf(used, records, model)
}

/** The factor at which the mean log velocity error of the n `used` outcomes of one cartridge is 0, its log shrunk toward 0 by n / (n + `shrinkRows`); `tooFewRows` under `fewestRows` outcomes, `outOfRange` where the factor lies outside 0.5 to 2. */
export function burnFactorOf(
  used: readonly Outcome[],
  records: Records,
  model: InteriorModel,
  { fewestRows = fewestFactorRows, shrinkRows = shrinkageRows } = {},
) {
  const n = used.length
  if (n < fewestRows) return { rows: n, reason: 'tooFewRows' as const }
  const at = (logFactor: number) => meanLogError(used, records, model, Math.exp(logFactor))
  const [low, high] = searched
  // a faster burn gives a higher velocity, so the mean error rises with the factor
  if (!(at(low) <= 0 && at(high) >= 0)) return { rows: n, reason: 'outOfRange' as const }
  const fitted = bisect((x) => at(x) < 0, searched, 30, true)
  return { rows: n, factor: Math.exp((n / (n + shrinkRows)) * fitted) }
}
