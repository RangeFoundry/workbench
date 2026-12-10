// The measurement of apps/docs/docs/research/interior-free-run-variants.md: each free-run variant against today's load, the burn coefficients refitted for each; it prints aggregates only
import { parseArgs } from 'node:util'
import { nth } from '@rangefoundry/statistics'
import {
  type ClassErrors,
  classesGain,
  groupsOf,
  keepsElasticity,
  lowersVelocity,
  type Paired,
  pairOutcomes,
} from '../src/before-after.ts'
import { estimatedNotUsed } from '../src/commands.ts'
import { type InteriorModel, loadOf, type Outcome, outcomes } from '../src/evaluate.ts'
import { fitPowders, withFit } from '../src/fit.ts'
import { type FreeRun, freeRuns } from '../src/free-run.ts'
import { isUsed, pressureBoundsOf } from '../src/metrics.ts'
import { builtInName, loadModel } from '../src/model.ts'
import { loadRecords, type Records, withoutEstimates } from '../src/records.ts'
import { type Row, readRows } from '../src/rows.ts'
import type { Split } from '../src/split.ts'

/** Whether the seating of `row` gives a jump above 0, the rows on which the variants (a) and (b) differ from today. */
function jumps(row: Row, records: Records) {
  let jump = 0
  loadOf(row, {
    ...records,
    freeRun: (load, seated) => {
      jump = seated.jump ?? 0
      return load
    },
  })
  return jump > 0
}

/** The fit and the outcomes of the training and validation rows with `freeRun` laid over each load, none for today's load. */
function runOf(rows: readonly Row[], records: Records, model: InteriorModel, freeRun: FreeRun | undefined) {
  const at: Records = { ...records, freeRun }
  // as `fit` with its defaults: velocity sigma 0.03, each powder fitted on its own training rows
  const fitted = fitPowders(rows, withoutEstimates(at), model, { velocitySigma: 0.03 })
  const pooled = withFit(at, fitted)
  const of = (split: Split) => estimatedNotUsed(outcomes(rows, pooled, model, [split]))
  return {
    fit: { powders: Object.keys(fitted.powders).length, notFitted: Object.keys(fitted.notFitted).length },
    training: of('training'),
    validation: of('validation'),
  }
}

/** Today's (`before`) and the variant's (`after`) errors on the rows both use, by {@link groupsOf}, with the one-sided 90 % pressure bound of each side and the used rows with a jump. */
function compared(today: readonly Outcome[], variant: readonly Outcome[], records: Records) {
  const paired = pairOutcomes(today, variant)
  const bound = (side: (p: Paired) => Outcome) => pressureBoundsOf(paired.map(side)).overall?.upper ?? null
  return {
    jumped: paired.filter((p) => isUsed(p.after) && jumps(p.after.row, records)).length,
    pressureBound: { before: bound((p) => p.before), after: bound((p) => p.after) },
    ...groupsOf(paired),
  }
}

/** What the rule reads of one side of the validation rows. */
interface Side {
  velocity: { median: number; p90: number } | null
  pressure: { median: number; p90: number } | null
  elasticity: number | null
}

/** What the rule reads of the validation split of one variant. */
interface Compared {
  all: { before: Side; after: Side }
  bySourceClass: ClassErrors
  pressureBound: { before: number | null; after: number | null }
}

/** The pressure median, P90 and bound of `side`, null where one is not printed. */
function pressureOf(side: Side, bound: number | null) {
  const list = [side.pressure?.median, side.pressure?.p90, bound]
  return list.every((x): x is number => typeof x === 'number') ? list : null
}

/** Whether the pressure median, P90 and bound of the variant are each not above today's, null where one is not printed. */
function pressureNotWorse({ all: { before, after }, pressureBound }: Compared) {
  const [b, a] = [pressureOf(before, pressureBound.before), pressureOf(after, pressureBound.after)]
  if (!b || !a) return null
  return a.every((x, i) => x <= nth(b, i))
}

/** The drop of the median velocity error where the variant qualifies, false where it does not, null where a value the rule reads is not printed. */
function gainOf(variant: Compared) {
  const { before, after } = variant.all
  const checks = [
    lowersVelocity(before.velocity, after.velocity),
    classesGain(variant.bySourceClass),
    pressureNotWorse(variant),
  ]
  if (checks.includes(null) || !before.velocity || !after.velocity) return null
  const qualifies = checks.every(Boolean) && keepsElasticity(before.elasticity, after.elasticity)
  return qualifies ? before.velocity.median - after.velocity.median : false
}

/** The rule fixed before any result, on the validation rows each variant and today both use: the adoption rule of the validation page on all rows and on `maker-tested` and `independent` each, with the pressure median, P90 and pressure bound not above today's; the choice is the qualifying variant of the largest drop of the median velocity error, `today` where none qualifies, null where a value the rule reads is not printed for any variant. */
export function choiceOf(variants: Readonly<Record<string, Compared>>) {
  const gains = Object.entries(variants).map(([name, v]) => [name, gainOf(v)] as const)
  if (gains.some(([, gain]) => gain === null)) return null
  let choice = 'today'
  let best = 0
  for (const [name, gain] of gains) if (typeof gain === 'number' && gain > best) [choice, best] = [name, gain]
  return choice
}

/** Today's fit, and per variant its fit and its errors beside today's on the rows both use, with the choice of {@link choiceOf}; no statistic stands on fewer than 5 rows. */
export function freeRunCheck(rows: readonly Row[], records: Records, model: InteriorModel) {
  const today = runOf(rows, records, model, undefined)
  const variants = Object.fromEntries(
    Object.entries(freeRuns).map(([name, freeRun]) => {
      const run = runOf(rows, records, model, freeRun)
      return [
        name,
        {
          fit: run.fit,
          training: compared(today.training, run.training, records),
          validation: compared(today.validation, run.validation, records),
        },
      ]
    }),
  )
  return {
    notice: 'simulation, not load data',
    choice: choiceOf(Object.fromEntries(Object.entries(variants).map(([name, v]) => [name, v.validation]))),
    today: { fit: today.fit },
    variants,
  }
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: { rows: { type: 'string' }, records: { type: 'string', multiple: true } },
  })
  if (!values.rows) {
    console.error('usage: free-run.mts --rows <rows.csv|folder> [--records <dir>]...')
    process.exit(2)
  }
  const { rows } = readRows(values.rows)
  const records = loadRecords(values.records ?? [])
  if (records.issues > 0)
    process.stderr.write(`${records.issues} problem(s) in the records; check them before relying on the result\n`)
  const { interior } = await loadModel(builtInName)
  console.log(JSON.stringify(freeRunCheck(rows, records, interior), null, 2))
}
