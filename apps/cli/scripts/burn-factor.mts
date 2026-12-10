// The measurement of apps/docs/docs/research/interior-burn-factor-per-cartridge.md: one burn coefficient factor per cartridge, scored on the held-out powders of the powder split; it prints aggregates only
import { parseArgs } from 'node:util'
import { percentile } from '@rangefoundry/statistics'
import { fewestRows, groupsOf, notUsed, pairOutcomes } from '../src/before-after.ts'
import { cartridgeBurnFactor, fewestFactorRows, shrinkageRows, withBurnFactor } from '../src/burn-factor.ts'
import { type InteriorModel, outcomes } from '../src/evaluate.ts'
import { fitPowders, withFit } from '../src/fit.ts'
import { builtInName, loadModel } from '../src/model.ts'
import { loadRecords, type Records, withoutEstimates } from '../src/records.ts'
import { type Row, readRows } from '../src/rows.ts'
import { powderHalfOf, powderSplitSalt, splitOf, splitSalt } from '../src/split.ts'

/** The fitted values of the training fit, which both sides share. */
type Fitted = Parameters<typeof withFit>[1]

/** The validation outcomes of `rows` under `records`, an estimated capacity not used, as in `verify`. */
const scored = (rows: readonly Row[], records: Records, model: InteriorModel) =>
  outcomes(rows, records, model, ['validation']).map((o) =>
    o.estimatedCapacity ? notUsed(o, { reason: 'estimatedCapacity' }) : o,
  )

/** The median and P90 of |ln factor| over `factors`, null on fewer than {@link fewestRows} cartridges. */
function spreadOf(factors: readonly number[]) {
  if (factors.length < fewestRows) return null
  const sorted = factors.map((f) => Math.abs(Math.log(f))).toSorted((a, b) => a - b)
  return { median: percentile(sorted, 0.5), p90: percentile(sorted, 0.9) }
}

/** The aggregates of the check: on the validation split, each cartridge's factor fitted on the rows of the `fit` half of the powder split and its rows of the `held` half scored without (`before`) and with it (`after`), the burn coefficients those of `fitted`; no statistic stands on fewer than 5 rows. */
export function burnFactorCheck(rows: readonly Row[], records: Records, fitted: Fitted, model: InteriorModel) {
  const pooled = withFit(records, fitted)
  const validation = rows.filter((r) => splitOf(r.cartridge) === 'validation')
  const cartridges = [...new Set(validation.map((r) => r.cartridge))]
  const ofHalf = (cartridge: string, half: 'fit' | 'held') =>
    validation.filter((r) => r.cartridge === cartridge && powderHalfOf(r.powder) === half)
  const factors = cartridges.map((c) => ({ cartridge: c, fit: cartridgeBurnFactor(ofHalf(c, 'fit'), pooled, model) }))
  const paired = factors.flatMap(({ cartridge, fit }) => {
    const held = ofHalf(cartridge, 'held')
    return pairOutcomes(scored(held, pooled, model), scored(held, withBurnFactor(pooled, fit.factor ?? 1), model))
  })
  const fittedFactors = factors.flatMap(({ fit }) =>
    fit.factor === undefined ? [] : [{ rows: fit.rows, factor: fit.factor }],
  )
  const groups = groupsOf(paired)
  return {
    notice: 'simulation, not load data',
    splitSalt,
    powderSplitSalt,
    fit: {
      powders: Object.keys(fitted.powders).length,
      notFitted: Object.keys(fitted.notFitted).length,
    },
    factors: {
      fewestRows: fewestFactorRows,
      shrinkageRows,
      cartridges: cartridges.length,
      fitted: fittedFactors.length,
      tooFewRows: factors.filter(({ fit }) => fit.reason === 'tooFewRows').length,
      outOfRange: factors.filter(({ fit }) => fit.reason === 'outOfRange').length,
      rows: fittedFactors.reduce((n, f) => n + f.rows, 0),
      logFactor: spreadOf(fittedFactors.map((f) => f.factor)),
    },
    gain: gainOf(groups),
    validation: groups,
  }
}

/** The adoption rule of the validation page: for both `maker-tested` and `independent`, the after median velocity error at least 0.1 percentage points below the before one and the after P90 not above it, and the velocity charge elasticity ratio of all rows not more than 0.05 further from 1 (not applied where either side has none); null when either class has no numbers. */
function gainOf(groups: ReturnType<typeof groupsOf>) {
  const decided = (['maker-tested', 'independent'] as const).map((c) => {
    const before = groups.bySourceClass[c]?.before.velocity
    const after = groups.bySourceClass[c]?.after.velocity
    if (!before || !after) return null
    return after.median <= before.median - 0.001 && after.p90 <= before.p90
  })
  if (decided.includes(null)) return null
  const { before, after } = groups.all
  const elasticity =
    before.elasticity === null || after.elasticity === null
      ? true
      : Math.abs(after.elasticity - 1) - Math.abs(before.elasticity - 1) <= 0.05
  return decided.every(Boolean) && elasticity
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: { rows: { type: 'string' }, records: { type: 'string', multiple: true } },
  })
  if (!values.rows) {
    console.error('usage: burn-factor.mts --rows <rows.csv|folder> [--records <dir>]...')
    process.exit(2)
  }
  const { rows } = readRows(values.rows)
  const records = loadRecords(values.records ?? [])
  if (records.issues > 0)
    process.stderr.write(`${records.issues} problem(s) in the records; check them before relying on the result\n`)
  const { interior } = await loadModel(builtInName)
  // as `verify --params fit-on-training` with its defaults: velocity sigma 0.03, each powder fitted on its own training rows
  const fitted = fitPowders(rows, withoutEstimates(records), interior, { velocitySigma: 0.03 })
  console.log(JSON.stringify(burnFactorCheck(rows, records, fitted, interior), null, 2))
}
