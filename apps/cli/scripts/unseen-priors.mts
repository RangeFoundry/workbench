// The measurement of apps/docs/docs/research/interior-family-priors-unseen-powder.md: family priors against the family median for a powder without a fit; it prints aggregates only
import { parseArgs } from 'node:util'
import { fromSi, type Powder } from '@rangefoundry/schema'
import { fewestRows, groupsOf, notUsed, type Paired, pairOutcomes } from '../src/before-after.ts'
import { type InteriorModel, type Outcome, outcomes } from '../src/evaluate.ts'
import { familyPriorPowder, widenedRange } from '../src/family-priors.ts'
import { fitPowders, withFit } from '../src/fit.ts'
import { isUsed, metricsOf } from '../src/metrics.ts'
import { builtInName, loadModel } from '../src/model.ts'
import { loadRecords, type Records, withoutEstimates } from '../src/records.ts'
import { type Row, readRows } from '../src/rows.ts'
import type { Split } from '../src/split.ts'
import { unseenPowder } from '../src/unseen.ts'

/** The fitted values of the training fit, which every estimate pools. */
type Fitted = Parameters<typeof withFit>[1]

/** The outcomes of the rows of `split` of `powder`, estimated from `others` by today's family median (`before`) and the family priors (`after`) on the same rows: a row either one refuses counts as not used by both, with the first reason; an estimated capacity is not used, as in `verify`. */
function pairedOutcomes(
  powder: Powder,
  rows: readonly Row[],
  pool: { records: Records; others: readonly Powder[] },
  run: { model: InteriorModel; split: Split },
) {
  const own = rows.filter((r) => r.powder === powder.id)
  const of = (estimate: Powder | undefined) => {
    const { interior: _, ...plain } = powder
    const powders = new Map(pool.records.powders).set(powder.id, estimate ?? plain)
    return outcomes(own, { ...pool.records, powders }, run.model, [run.split]).map((o) =>
      o.estimatedCapacity ? notUsed(o, { reason: 'estimatedCapacity' }) : o,
    )
  }
  return pairOutcomes(of(unseenPowder(powder, pool.others)), of(familyPriorPowder(powder, pool.others)))
}

/** Share of the `after` rows with a printed pressure inside the model's peak widened by `widening`, null without a widening or on fewer than {@link fewestRows} such rows. */
function coverageOf(after: readonly Outcome[], widening: number | null) {
  const pressured = after.filter(isUsed).flatMap((o) => (o.row.pressure === undefined ? [] : [o]))
  if (widening === null || pressured.length < fewestRows) return null
  const inside = pressured.filter((o) => {
    const peak = fromSi('pressure', o.prediction.pressure)
    const range = widenedRange({ low: peak, high: peak }, widening)
    const printed = o.row.pressure ?? Number.NaN
    return printed >= range.low && printed <= range.high
  })
  return inside.length / pressured.length
}

/** The aggregates of the leave-one-powder-out check: each powder of `records` with interior parameters and rows of a split, predicted from the other powders of `fitted` by today's family median (`before`) and the family priors (`after`); the pressure widening is the after P90 pressure error of the training split; no statistic stands on fewer than 5 rows. */
export function unseenPriorsCheck(rows: readonly Row[], records: Records, fitted: Fitted, model: InteriorModel) {
  const pooled = withFit(records, fitted)
  const others = Object.keys(fitted.powders).flatMap((id) => {
    const powder = pooled.powders.get(id)
    return powder?.interior ? [powder] : []
  })
  const predicted = [...new Set(rows.map((r) => r.powder))].flatMap((id) => {
    const powder = records.powders.get(id)
    return powder?.interior ? [powder] : []
  })
  const heldOut = (split: Split) =>
    predicted.flatMap((powder) => pairedOutcomes(powder, rows, { records: pooled, others }, { model, split }))
  const training = heldOut('training')
  const validation = heldOut('validation')
  // the after rows as the priors alone give them, the rows the family median refuses included
  const errors = metricsOf(
    training.map((p) => p.own),
    null,
  ).pressure
  const widening = errors && errors.rows >= fewestRows ? errors.p90 : null
  const groups = (list: readonly Paired[]) => ({
    powders: new Set(list.map((p) => p.after.row.powder)).size,
    // once per split: a coverage per class would give that of a class too small to show by subtraction
    pressureCoverage: coverageOf(
      list.map((p) => p.own),
      widening,
    ),
    ...groupsOf(list),
  })
  const validationGroups = groups(validation)
  return {
    notice: 'simulation, not load data',
    fit: {
      powders: Object.keys(fitted.powders).length,
      notFitted: Object.keys(fitted.notFitted).length,
    },
    pressureWidening: widening,
    gain: gainOf(validationGroups.bySourceClass),
    training: groups(training),
    validation: validationGroups,
  }
}

/** The rule fixed before any result: a gain where on the validation split, for both `maker-tested` and `independent`, the after median velocity error is at least 0.1 percentage points below the before one and the after P90 is not above it; null when either class has no numbers; pressure does not decide. */
function gainOf(classes: ReturnType<typeof groupsOf>['bySourceClass']) {
  const decided = (['maker-tested', 'independent'] as const).map((c) => {
    const before = classes[c]?.before.velocity
    const after = classes[c]?.after.velocity
    if (!before || !after) return null
    return after.median <= before.median - 0.001 && after.p90 <= before.p90
  })
  return decided.includes(null) ? null : decided.every(Boolean)
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: { rows: { type: 'string' }, records: { type: 'string', multiple: true } },
  })
  if (!values.rows) {
    console.error('usage: unseen-priors.mts --rows <rows.csv|folder> [--records <dir>]...')
    process.exit(2)
  }
  const { rows } = readRows(values.rows)
  const records = loadRecords(values.records ?? [])
  if (records.issues > 0)
    process.stderr.write(`${records.issues} problem(s) in the records; check them before relying on the result\n`)
  const { interior } = await loadModel(builtInName)
  // as `fit` with its defaults: velocity sigma 0.03, each powder fitted on its own training rows
  const fitted = fitPowders(rows, withoutEstimates(records), interior, { velocitySigma: 0.03 })
  const result = unseenPriorsCheck(rows, records, fitted, interior)
  console.log(JSON.stringify(result, null, 2))
}
