// The velocity residual check of apps/docs/docs/models/validation.md; it prints aggregates only
import { parseArgs } from 'node:util'
import { interior } from '@rangefoundry/ballistics'
import { compareKeys } from '@rangefoundry/schema'
import { nth } from '@rangefoundry/statistics'
import { loadOf, type Outcome, outcomes } from '../src/evaluate.ts'
import { fitPowders, withFit } from '../src/fit.ts'
import { foldCount, foldsOf } from '../src/folds.ts'
import { groupBySourceClass, halfWidthOf, isUsed, metricsOf } from '../src/metrics.ts'
import { loadRecords, type Records, withoutEstimates } from '../src/records.ts'
import type { Metrics } from '../src/result.ts'
import { type Row, readRows, sourceClasses } from '../src/rows.ts'
import { splitOf } from '../src/split.ts'
import { cachedScorer, leaveOneSourceOut, type SubsetScorer } from '../src/validation-splits.ts'

/** Fixed before any run on measured rows: no tuning on the validation split. */
export const boostSettings = { rounds: 200, depth: 3, learningRate: 0.05, minLeaf: 20, bins: 32 }

/** A group with fewer used rows is not printed; the owner checks the rest before publishing. */
const minPrinted = 5

/** The velocity sigma of `verify --params fit-on-training` by default. */
const velocitySigma = 0.03

type Used = Outcome & { prediction: { velocity: number; pressure: number } }

/** Charge ratio, loading density (kg/m3), expansion ratio, barrel length (mm), sectional density (kg/m2) of each used outcome. */
export type Covariates = ReadonlyMap<Outcome, readonly number[]>

type Tree = { value: number } | { feature: number; threshold: number; left: Tree; right: Tree }

/** Upper bin edges of `values`: each distinct value when they are at most `bins`, else their quantiles at k / bins; never the largest, so no bin is empty. */
function edgesOf(values: readonly number[], bins: number) {
  const sorted = values.toSorted((a, b) => a - b)
  const distinct = [...new Set(sorted)]
  const edges =
    distinct.length <= bins
      ? distinct
      : Array.from({ length: bins - 1 }, (_, k) =>
          nth(sorted, Math.floor(((k + 1) * sorted.length) / bins)),
        )
  const largest = nth(sorted, sorted.length - 1)
  return [...new Set(edges)].filter((edge) => edge < largest)
}

/** The first bin whose upper edge holds `x`, the last bin above every edge. */
const binOf = (edges: readonly number[], x: number) => {
  const i = edges.findIndex((edge) => x <= edge)
  return i < 0 ? edges.length : i
}

/** The binned covariates, their bin edges and the target a tree is grown on. */
interface Grid {
  bins: readonly Uint8Array[]
  edges: readonly (readonly number[])[]
  target: Float64Array
}

/** The split of the rows `index` (target sum `sum`) with the largest drop of the squared error, feature -1 without one. */
function bestSplit({ bins, edges, target }: Grid, index: readonly number[], sum: number) {
  const { minLeaf } = boostSettings
  let best = { gain: 0, feature: -1, bin: -1 }
  for (const [feature, column] of bins.entries()) {
    const count = nth(edges, feature).length + 1
    const sums = new Float64Array(count)
    const counts = new Uint32Array(count)
    for (const i of index) {
      const b = nth(column, i)
      sums[b] = nth(sums, b) + nth(target, i)
      counts[b] = nth(counts, b) + 1
    }
    let left = 0
    let n = 0
    for (let bin = 0; bin < count - 1; bin++) {
      left += nth(sums, bin)
      n += nth(counts, bin)
      const m = index.length - n
      if (n < minLeaf || m < minLeaf) continue
      const gain = (left * left) / n + (sum - left) ** 2 / m - (sum * sum) / index.length
      if (gain > best.gain) best = { gain, feature, bin }
    }
  }
  return best
}

/** A regression tree on the target of `grid` over the rows `index`. */
function grow(grid: Grid, index: readonly number[], depth: number): Tree {
  let sum = 0
  for (const i of index) sum += nth(grid.target, i)
  const leaf = { value: sum / index.length }
  if (depth === 0 || index.length < 2 * boostSettings.minLeaf) return leaf
  const { feature, bin } = bestSplit(grid, index, sum)
  if (feature < 0) return leaf
  const column = nth(grid.bins, feature)
  return {
    feature,
    threshold: nth(nth(grid.edges, feature), bin),
    left: grow(
      grid,
      index.filter((i) => nth(column, i) <= bin),
      depth - 1,
    ),
    right: grow(
      grid,
      index.filter((i) => nth(column, i) > bin),
      depth - 1,
    ),
  }
}

const valueOf = (tree: Tree, x: readonly number[]): number =>
  'value' in tree
    ? tree.value
    : valueOf(nth(x, tree.feature) <= tree.threshold ? tree.left : tree.right, x)

/** Gradient boosting of regression trees on the squared error of `y` over the rows `x`, with {@link boostSettings}; at least one row. */
export function boost(x: readonly (readonly number[])[], y: readonly number[]) {
  const { rounds, depth, learningRate, bins: binCount } = boostSettings
  const width = nth(x, 0).length
  const edges = Array.from({ length: width }, (_, f) =>
    edgesOf(
      x.map((r) => nth(r, f)),
      binCount,
    ),
  )
  const bins = edges.map((e, f) => Uint8Array.from(x, (r) => binOf(e, nth(r, f))))
  const base = y.reduce((a, b) => a + b, 0) / y.length
  const residual = Float64Array.from(y, (v) => v - base)
  const index = x.map((_, i) => i)
  const trees: Tree[] = []
  for (let k = 0; k < rounds; k++) {
    const tree = grow({ bins, edges, target: residual }, index, depth)
    trees.push(tree)
    for (const [i, r] of x.entries())
      residual[i] = nth(residual, i) - learningRate * valueOf(tree, r)
  }
  return (r: readonly number[]) =>
    trees.reduce((total, tree) => total + learningRate * valueOf(tree, r), base)
}

/** The covariates of each used outcome of `run`; an estimated capacity counts as not used, as in `verify`. */
export function withCovariates(run: readonly Outcome[], records: Records) {
  const covariates = new Map<Outcome, readonly number[]>()
  const scored = run.map((o): Outcome => {
    if (o.estimatedCapacity) return { ...o, prediction: { reason: 'estimatedCapacity' } }
    const load = isUsed(o) && o.row.barrel !== undefined ? loadOf(o.row, records) : undefined
    if (load === undefined || typeof load === 'string') return o
    const { chamber, barrel, bullet, charge } = load
    covariates.set(o, [
      charge / bullet.mass,
      charge / chamber.volume,
      (chamber.volume + chamber.boreArea * barrel.length) / chamber.volume,
      o.row.barrel ?? 0,
      bullet.mass / chamber.boreDiameter ** 2,
    ])
    return o
  })
  return { scored, covariates }
}

/** A scorer that corrects each held-out velocity by exp of what `learn` fits to the log ratios of the used `kept` outcomes. */
function correcting(
  covariates: Covariates,
  learn: (kept: readonly Used[]) => (o: Used) => number,
): SubsetScorer {
  return (kept, held) => {
    const usable = kept.filter((o): o is Used => isUsed(o) && covariates.has(o))
    if (usable.length === 0 || held.length === 0) return null
    const g = learn(usable)
    const scored = held.map((o): Outcome => {
      if (!isUsed(o) || !covariates.has(o)) return o
      return {
        ...o,
        prediction: { ...o.prediction, velocity: o.prediction.velocity * Math.exp(g(o)) },
      }
    })
    return { interval: { basis: 'training', ...halfWidthOf(kept) }, scored }
  }
}

const logRatio = (o: Used) => Math.log(o.row.velocity / o.prediction.velocity)

/** Whether `candidate` moves the velocity charge elasticity ratio no more than 0.05 further from 1 than `base`, true where either has none. */
function keepsElasticity(base: Metrics, candidate: Metrics) {
  const rb = base.elasticity?.velocity?.ratio
  const rc = candidate.elasticity?.velocity?.ratio
  return rb == null || rc == null || Math.abs(rc - 1) - Math.abs(rb - 1) <= 0.05
}

/** By the adoption rule of validation.md: the median at least 0.1 points lower, the P90 not higher and {@link keepsElasticity}. */
function beats(base: Metrics, candidate: Metrics) {
  const [b, c] = [base.velocity, candidate.velocity]
  if (!b || !c) return null
  return c.median <= b.median - 0.001 && c.p90 <= b.p90 && keepsElasticity(base, candidate)
}

const summaryOf = (m: Metrics) => ({
  median: m.velocity?.median ?? null,
  p90: m.velocity?.p90 ?? null,
  elasticityRatio: m.elasticity?.velocity?.ratio ?? null,
})

/** The three models on one group, or null below {@link minPrinted} used rows. */
function line(
  physics: Metrics | undefined,
  constant: Metrics | undefined,
  boosted: Metrics | undefined,
) {
  if (!physics || !constant || !boosted || physics.rows.used < minPrinted) return null
  return {
    rows: physics.rows.used,
    physics: summaryOf(physics),
    constant: summaryOf(constant),
    boosted: summaryOf(boosted),
    beatsPhysics: beats(physics, boosted),
    beatsConstant: beats(constant, boosted),
  }
}

type Grouped = {
  overall: Metrics
  bySourceClass?: ReturnType<typeof groupBySourceClass> | undefined
} | null

/** The lines of one held-out scheme run with each scorer. */
function compared(physics: Grouped, constant: Grouped, boosted: Grouped) {
  if (!physics || !constant || !boosted) return null
  const bySourceClass = Object.fromEntries(
    sourceClasses.flatMap((c) => {
      const l = line(
        physics.bySourceClass?.[c],
        constant.bySourceClass?.[c],
        boosted.bySourceClass?.[c],
      )
      return l ? [[c, l]] : []
    }),
  )
  return { overall: line(physics.overall, constant.overall, boosted.overall), bySourceClass }
}

/** Whether the log ratio of printed over model velocity is predictable from the covariates on rows the learner did not see, against the model and against a constant correction; aggregates only, no row, source or cartridge. */
export function residualCheck(
  training: readonly Outcome[],
  validation: readonly Outcome[],
  covariates: Covariates,
) {
  const families = [...new Set([...covariates.keys()].map((o) => o.family))].toSorted(compareKeys)
  const features = (o: Outcome) => [
    ...(covariates.get(o) ?? []),
    ...families.map((f) => (f === o.family ? 1 : 0)),
  ]
  const constant = correcting(covariates, (kept) => {
    const mean = kept.reduce((sum, o) => sum + logRatio(o), 0) / kept.length
    return () => mean
  })
  const boosted = correcting(covariates, (kept) => {
    const g = boost(kept.map(features), kept.map(logRatio))
    return (o) => g(features(o))
  })
  const sources = [cachedScorer, constant, boosted].map((score) =>
    leaveOneSourceOut(training, validation, score),
  )
  const held = [cachedScorer, constant, boosted].map((score) => {
    const r = score(training, validation)
    return (
      r && { overall: metricsOf(r.scored, null), bySourceClass: groupBySourceClass(r.scored, null) }
    )
  })
  const [s0, s1, s2] = sources
  const [h0, h1, h2] = held
  return {
    notice: 'simulation, not load data',
    rows: {
      training: training.filter((o) => covariates.has(o)).length,
      validation: validation.filter((o) => covariates.has(o)).length,
    },
    settings: boostSettings,
    leaveOneSourceOut: s0 && {
      sources: s0.sources,
      omitted: s0.omitted ?? null,
      ...compared(s0, s1 ?? null, s2 ?? null),
    },
    cartridgesHeldOut: compared(h0 ?? null, h1 ?? null, h2 ?? null),
  }
}

/** `records` with the burn coefficients fitted to the training rows of `rows`; a powder `held` names that the fit has no value for counts as not fitted, so record values never stand in. */
function fittedOn(rows: readonly Row[], records: Records, held: readonly Row[] = []) {
  const fit = fitPowders(rows, withoutEstimates(records), interior, { velocitySigma })
  const unnamed = held.flatMap((r) => (Object.hasOwn(fit.powders, r.powder) ? [] : [r.powder]))
  const notFitted = {
    ...Object.fromEntries(unnamed.map((id) => [id, 'noUsableRow' as const])),
    ...fit.notFitted,
  }
  return withFit(records, { powders: fit.powders, notFitted })
}

/** The training outcomes, each predicted by a fit on the other folds of training cartridges, so the learner sees residuals of rows the physics fit did not see as on the validation rows; and the validation outcomes under the fit on all training rows, as `verify --params fit-on-training`. */
export function physicsRun(rows: readonly Row[], records: Records) {
  const trainingRows = rows.filter((r) => splitOf(r.cartridge) === 'training')
  const foldOf = foldsOf(trainingRows.map((r) => r.cartridge))
  const training = Array.from({ length: foldCount }, (_, fold) => {
    const kept = trainingRows.filter((r) => foldOf.get(r.cartridge) !== fold)
    const held = trainingRows.filter((r) => foldOf.get(r.cartridge) === fold)
    const fitted = fittedOn(kept, records, held)
    return withCovariates(outcomes(held, fitted, interior, ['training']), fitted)
  })
  const fitted = fittedOn(rows, records)
  const validation = withCovariates(outcomes(rows, fitted, interior, ['validation']), fitted)
  return {
    training: training.flatMap((t) => t.scored),
    validation: validation.scored,
    covariates: new Map([...training.flatMap((t) => [...t.covariates]), ...validation.covariates]),
  }
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: { rows: { type: 'string' }, records: { type: 'string', multiple: true } },
  })
  if (!values.rows) {
    console.error('usage: velocity-residual.mts --rows <rows.csv|folder> [--records <dir>]...')
    process.exit(2)
  }
  const run = physicsRun(readRows(values.rows).rows, loadRecords(values.records ?? []))
  console.log(JSON.stringify(residualCheck(run.training, run.validation, run.covariates), null, 2))
}
