// The measurement of apps/docs/docs/research/interior-family-priors-unseen-powder.md: family priors against the family median for a powder without a fit; it prints aggregates only
import { parseArgs } from 'node:util'
import { fromSi, type Powder } from '@rangefoundry/schema'
import { type InteriorModel, type Outcome, outcomes } from '../src/evaluate.ts'
import { familyPriorPowder, widenedRange } from '../src/family-priors.ts'
import { fitPowders, withFit } from '../src/fit.ts'
import { isUsed, metricsOf } from '../src/metrics.ts'
import { builtInName, loadModel } from '../src/model.ts'
import { loadRecords, type Records, withoutEstimates } from '../src/records.ts'
import { type Row, readRows, type SourceClass, sourceClasses, sourceClassOf } from '../src/rows.ts'
import type { Split } from '../src/split.ts'
import { unseenPowder } from '../src/unseen.ts'

/** Fewest rows a printed median, P90 or coverage stands on, so that no group stands for a row. */
const fewestRows = 5

/** The fitted values of the training fit, which every estimate pools. */
type Fitted = Parameters<typeof withFit>[1]

/** `outcome` not used for `reason`. */
const notUsed = (outcome: Outcome, reason: Outcome['prediction']) => ({
  ...outcome,
  prediction: reason,
})

/** Which estimator alone refused a row, null where both or neither did. */
function refusedAlone(before: Outcome, after: Outcome) {
  if (isUsed(before) === isUsed(after)) return null
  return isUsed(before) ? ('after' as const) : ('before' as const)
}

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
  const after = of(familyPriorPowder(powder, pool.others))
  return of(unseenPowder(powder, pool.others)).flatMap((b, i) => {
    const a = after[i]
    if (!a) return []
    const refused = [b, a].find((o) => !isUsed(o))
    // a row one estimator alone refuses is counted, so that dropping it for both hides no refusal
    const alone = refusedAlone(b, a)
    return refused
      ? [
          {
            before: notUsed(b, refused.prediction),
            after: notUsed(a, refused.prediction),
            alone,
            own: a,
          },
        ]
      : [{ before: b, after: a, alone, own: a }]
  })
}

type Paired = ReturnType<typeof pairedOutcomes>[number]

/** The median and P90 of `metrics`, null on fewer than {@link fewestRows} rows. */
const shown = (metrics: ReturnType<typeof metricsOf>) => ({
  velocity: metrics.rows.used >= fewestRows ? metrics.velocity : null,
  pressure: (metrics.pressure?.rows ?? 0) >= fewestRows ? metrics.pressure : null,
})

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

/** The rows, the before and after errors and the coverage of the widened range of `paired`. */
function groupOf(paired: readonly Paired[]) {
  const before = metricsOf(
    paired.map((p) => p.before),
    null,
  )
  const after = metricsOf(
    paired.map((p) => p.after),
    null,
  )
  return {
    rows: after.rows,
    refusedByOneOnly: {
      before: paired.filter((p) => p.alone === 'before').length,
      after: paired.filter((p) => p.alone === 'after').length,
    },
    before: shown(before),
    after: shown(after),
  }
}

/** All rows and those of each source class present, each as {@link groupOf}. */
function groupsOf(paired: readonly Paired[]) {
  return {
    all: groupOf(paired),
    bySourceClass: Object.fromEntries(
      sourceClasses.flatMap((c) => {
        const list = paired.filter((p) => sourceClassOf(p.after.row) === c)
        return list.length > 0 ? [[c, groupOf(list)]] : []
      }),
    ) as Partial<Record<SourceClass, ReturnType<typeof groupOf>>>,
  }
}

/** The aggregates of the leave-one-powder-out check: each powder of `records` with interior parameters and rows of a split, predicted from the other powders of `fitted` by today's family median (`before`) and the family priors (`after`); the pressure widening is the after P90 pressure error of the training split; no statistic stands on fewer than 5 rows. */
export function unseenPriorsCheck(
  rows: readonly Row[],
  records: Records,
  fitted: Fitted,
  model: InteriorModel,
) {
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
    predicted.flatMap((powder) =>
      pairedOutcomes(powder, rows, { records: pooled, others }, { model, split }),
    )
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
function gainOf(classes: Partial<Record<SourceClass, ReturnType<typeof groupOf>>>) {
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
    process.stderr.write(
      `${records.issues} problem(s) in the records; check them before relying on the result\n`,
    )
  const { interior } = await loadModel(builtInName)
  // as `fit` with its defaults: velocity sigma 0.03, each powder fitted on its own training rows
  const fitted = fitPowders(rows, withoutEstimates(records), interior, { velocitySigma: 0.03 })
  const result = unseenPriorsCheck(rows, records, fitted, interior)
  console.log(JSON.stringify(result, null, 2))
}
