// The measurement of apps/docs/docs/research/interior-free-run-variants.md: each free-run variant against today's load, the burn coefficients refitted for each; it prints aggregates only
import { parseArgs } from 'node:util'
import { nth } from '@rangefoundry/statistics'
import { estimatedNotUsed } from '../src/commands.ts'
import { type InteriorModel, loadOf, type Outcome, outcomes } from '../src/evaluate.ts'
import { fitPowders, withFit } from '../src/fit.ts'
import { type FreeRun, freeRuns } from '../src/free-run.ts'
import { isUsed, metricsOf, pressureBoundsOf } from '../src/metrics.ts'
import { builtInName, loadModel } from '../src/model.ts'
import { loadRecords, type Records, withoutEstimates } from '../src/records.ts'
import { type Row, readRows, sourceClasses, sourceClassOf } from '../src/rows.ts'
import type { Split } from '../src/split.ts'

/** Fewest rows a printed median or P90 stands on, so that no group stands for a row. */
const fewestRows = 5

/** Least drop of the validation median velocity error below today's that chooses a variant, so that fit noise does not. */
const minimumGain = 0.001

/** The median and P90 of `metrics`, null on fewer than {@link fewestRows} rows. */
const shown = (metrics: ReturnType<typeof metricsOf>) => ({
  velocity: metrics.rows.used >= fewestRows ? metrics.velocity : null,
  pressure: (metrics.pressure?.rows ?? 0) >= fewestRows ? metrics.pressure : null,
})

/** The velocity charge elasticity ratio of `metrics`, null on fewer than {@link fewestRows} ladders. */
const elasticityRatio = (metrics: ReturnType<typeof metricsOf>) => {
  const velocity = metrics.elasticity?.velocity
  return velocity && velocity.groups >= fewestRows ? velocity.ratio : null
}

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

/** The rows, the used rows with a jump, the errors, the 90 % pressure bound and the errors per source class of `list`. */
function groupOf(list: readonly Outcome[], records: Records) {
  const metrics = metricsOf(list, null)
  return {
    rows: metrics.rows,
    jumped: list.filter((o) => isUsed(o) && jumps(o.row, records)).length,
    ...shown(metrics),
    pressureBound: pressureBoundsOf(list).overall?.upper ?? null,
    elasticity: elasticityRatio(metrics),
    bySourceClass: Object.fromEntries(
      sourceClasses.flatMap((c) => {
        const own = list.filter((o) => sourceClassOf(o.row) === c)
        if (own.length === 0) return []
        const m = metricsOf(own, null)
        return [[c, { rows: m.rows.used, ...shown(m) }]]
      }),
    ),
  }
}

type Group = ReturnType<typeof groupOf>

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

/** `outcome` not used for `reason`. */
const notUsed = (outcome: Outcome, reason: Outcome['prediction']): Outcome => ({ ...outcome, prediction: reason })

/** Today's and the variant's groups over the rows both use, rows either refuses counted as not used by both with the first reason, and the rows each alone refuses; both lists hold the same rows in the same order. */
function paired(today: readonly Outcome[], variant: readonly Outcome[], records: Records) {
  const pairs = today.flatMap((t, i): [Outcome, Outcome][] => {
    const v = variant[i]
    if (!v) return []
    const refused = [t, v].find((o) => !isUsed(o))
    return [refused ? [notUsed(t, refused.prediction), notUsed(v, refused.prediction)] : [t, v]]
  })
  return {
    refusedByOneOnly: {
      today: today.filter((t, i) => !isUsed(t) && variant[i] && isUsed(variant[i])).length,
      variant: variant.filter((v, i) => !isUsed(v) && today[i] && isUsed(today[i])).length,
    },
    today: groupOf(
      pairs.map(([t]) => t),
      records,
    ),
    variant: groupOf(
      pairs.map(([, v]) => v),
      records,
    ),
  }
}

/** What the rule reads of a group of the validation split. */
type Decided = Pick<Group, 'velocity' | 'pressure' | 'pressureBound' | 'elasticity' | 'bySourceClass'>

/** The classes a gain must hold on (`apps/docs/docs/models/validation.md`, "Thresholds"). */
const deciding = ['maker-tested', 'independent'] as const

/** Whether the median velocity error falls by at least {@link minimumGain} and its P90 does not rise on each deciding class, null where a class has no numbers on either side. */
function holdsPerClass(today: Decided, variant: Decided) {
  const pairs = deciding.map((c) => [today.bySourceClass[c]?.velocity, variant.bySourceClass[c]?.velocity] as const)
  if (!pairs.every(([t, v]) => t && v)) return null
  return pairs.every(([t, v]) => t && v && v.median <= t.median - minimumGain && v.p90 <= t.p90)
}

/** Whether the variant moves the velocity charge elasticity ratio no more than 0.05 further from 1 than today; true where either has none. */
const keepsElasticity = (today: Decided, variant: Decided) =>
  today.elasticity === null ||
  variant.elasticity === null ||
  Math.abs(variant.elasticity - 1) - Math.abs(today.elasticity - 1) <= 0.05

/** The drop of the median velocity error below today's where the variant qualifies, false where it does not, null where a value of either side is not printed. */
function gainOf({ today, variant }: { today: Decided; variant: Decided }) {
  const numbers = (g: Decided) => {
    const list = [g.velocity?.median, g.velocity?.p90, g.pressure?.median, g.pressure?.p90, g.pressureBound]
    return list.every((x): x is number => typeof x === 'number') ? list : null
  }
  const [t, v] = [numbers(today), numbers(variant)]
  const perClass = holdsPerClass(today, variant)
  if (!t || !v || perClass === null) return null
  const gain = nth(t, 0) - nth(v, 0)
  const notWorse = v.every((x, i) => x <= nth(t, i) || i === 0)
  return gain >= minimumGain && notWorse && perClass && keepsElasticity(today, variant) ? gain : false
}

/** The rule fixed before any result, on the validation rows each variant and today both use, the adoption rule of the validation page with the pressure added: a variant qualifies where its median velocity error is at least 0.1 percentage points below today's with a P90 not above it, on all rows and on `maker-tested` and `independent` each, its pressure median and P90 and pressure bound are each not above today's, and its velocity charge elasticity ratio is no more than 0.05 further from 1; the choice is the qualifying variant of the largest drop, `today` where none qualifies, null where a value but the ratio is not printed for any variant or today. */
export function choiceOf(variants: Readonly<Record<string, { today: Decided; variant: Decided }>>) {
  const gains = Object.entries(variants).map(([name, pair]) => [name, gainOf(pair)] as const)
  if (gains.some(([, gain]) => gain === null)) return null
  let choice = 'today'
  let best = 0
  for (const [name, gain] of gains) if (typeof gain === 'number' && gain > best) [choice, best] = [name, gain]
  return choice
}

/** Today's fit and errors of `rows`, and per variant its fit and its errors beside today's on the rows both use, with the choice of {@link choiceOf}; no statistic stands on fewer than 5 rows. */
export function freeRunCheck(rows: readonly Row[], records: Records, model: InteriorModel) {
  const today = runOf(rows, records, model, undefined)
  const variants = Object.fromEntries(
    Object.entries(freeRuns).map(([name, freeRun]) => {
      const run = runOf(rows, records, model, freeRun)
      return [
        name,
        {
          fit: run.fit,
          training: paired(today.training, run.training, records),
          validation: paired(today.validation, run.validation, records),
        },
      ]
    }),
  )
  return {
    notice: 'simulation, not load data',
    choice: choiceOf(Object.fromEntries(Object.entries(variants).map(([name, v]) => [name, v.validation]))),
    today: {
      fit: today.fit,
      training: groupOf(today.training, records),
      validation: groupOf(today.validation, records),
    },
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
