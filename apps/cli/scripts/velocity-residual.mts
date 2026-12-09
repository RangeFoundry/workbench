// The velocity residual check of apps/docs/docs/models/validation.md; it prints aggregates only
import { parseArgs } from 'node:util'
import { interior } from '@rangefoundry/ballistics'
import { compareKeys } from '@rangefoundry/schema'
import { nth } from '@rangefoundry/statistics'
import { loadOf, type Outcome, outcomes } from '../src/evaluate.ts'
import { fitPowders, withFit } from '../src/fit.ts'
import { isUsed } from '../src/metrics.ts'
import { loadRecords, type Records, withoutEstimates } from '../src/records.ts'
import { readRows, type SourceClass, sourceClasses, sourceClassOf } from '../src/rows.ts'
import type { Split } from '../src/split.ts'
import { percentile } from '../src/stats.ts'

/** Fixed before any run on measured rows: no tuning on the validation split. */
export const boostSettings = { rounds: 200, depth: 3, learningRate: 0.05, minLeaf: 20, bins: 32 }

/** A group with fewer used rows is not printed, as in the published tables of validation.md. */
const minPrinted = 5

/** A used row of the physics model with the covariates the model already has. */
export interface Sample {
  split: Split
  table: string | undefined
  sourceClass: SourceClass
  family: string
  /** Charge ratio, loading density (kg/m3), expansion ratio, barrel length (mm), sectional density (kg/m2). */
  covariates: readonly number[]
  /** Model and printed muzzle velocity, m/s. */
  model: number
  printed: number
}

type Tree = { value: number } | { feature: number; threshold: number; left: Tree; right: Tree }

/** Upper bin edges of `values`: their quantiles at k / bins, each once. */
function edgesOf(values: readonly number[], bins: number) {
  const sorted = values.toSorted((a, b) => a - b)
  const edges = Array.from({ length: bins - 1 }, (_, k) =>
    nth(sorted, Math.floor(((k + 1) * sorted.length) / bins)),
  )
  return [...new Set(edges)]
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

/** The samples of the used training and validation outcomes; a row whose load cannot be built again is left out. */
export function samplesOf(run: readonly Outcome[], records: Records): Sample[] {
  return run.flatMap((o) => {
    if (!isUsed(o) || o.estimatedCapacity || o.split === 'test' || o.row.barrel === undefined)
      return []
    const load = loadOf(o.row, records)
    if (typeof load === 'string') return []
    const { chamber, barrel, bullet, charge } = load
    return [
      {
        split: o.split,
        table: o.row.table,
        sourceClass: sourceClassOf(o.row),
        family: o.family,
        covariates: [
          charge / bullet.mass,
          charge / chamber.volume,
          (chamber.volume + chamber.boreArea * barrel.length) / chamber.volume,
          o.row.barrel,
          bullet.mass / chamber.boreDiameter ** 2,
        ],
        model: o.prediction.velocity,
        printed: o.row.velocity,
      },
    ]
  })
}

/** A held-out sample with the corrected model velocity. */
interface Scored {
  sample: Sample
  corrected: number
}

/** Median and P90 of the absolute relative errors against the printed velocity. */
function errors(scored: readonly Scored[], velocity: (s: Scored) => number) {
  const e = scored.map((s) => Math.abs(velocity(s) - s.sample.printed) / s.sample.printed)
  return { median: percentile(e, 0.5) ?? 0, p90: percentile(e, 0.9) ?? 0 }
}

/** Physics and corrected errors of `scored`; `beats` by the adoption rule of validation.md: the median at least 0.1 points lower and the P90 not higher. */
function compared(scored: readonly Scored[]) {
  if (scored.length < minPrinted) return null
  const physics = errors(scored, (s) => s.sample.model)
  const corrected = errors(scored, (s) => s.corrected)
  return {
    rows: scored.length,
    physics,
    corrected,
    beats: corrected.median <= physics.median - 0.001 && corrected.p90 <= physics.p90,
  }
}

/** Overall and per source class; a class with fewer than {@link minPrinted} rows is left out. */
function report(scored: readonly Scored[]) {
  const bySourceClass = Object.fromEntries(
    sourceClasses.flatMap((c) => {
      const line = compared(scored.filter((s) => s.sample.sourceClass === c))
      return line ? [[c, line]] : []
    }),
  )
  return { overall: compared(scored), bySourceClass }
}

/** Whether the log ratio of printed over model velocity is predictable from the covariates on rows the boosting did not see; aggregates only, no row, source or cartridge. */
export function residualCheck(samples: readonly Sample[]) {
  const families = [...new Set(samples.map((s) => s.family))].toSorted(compareKeys)
  const features = (s: Sample) => [
    ...s.covariates,
    ...families.map((f) => (f === s.family ? 1 : 0)),
  ]
  const corrected = (kept: readonly Sample[], held: readonly Sample[]): Scored[] => {
    const g = boost(
      kept.map(features),
      kept.map((s) => Math.log(s.printed / s.model)),
    )
    return held.map((sample) => ({
      sample,
      corrected: sample.model * Math.exp(g(features(sample))),
    }))
  }
  const training = samples.filter((s) => s.split === 'training')
  const validation = samples.filter((s) => s.split === 'validation')
  const attributed = training.filter((s) => s.table !== undefined)
  const sources = [
    ...new Set(validation.flatMap((s) => (s.table === undefined ? [] : [s.table]))),
  ].toSorted(compareKeys)
  let omitted = 0
  const bySource = sources.flatMap((source) => {
    const kept = attributed.filter((s) => s.table !== source)
    if (kept.length === 0) {
      omitted += 1
      return []
    }
    return corrected(
      kept,
      validation.filter((s) => s.table === source),
    )
  })
  return {
    notice: 'simulation, not load data',
    rows: { training: training.length, validation: validation.length },
    settings: boostSettings,
    leaveOneSourceOut: { sources: sources.length - omitted, omitted, ...report(bySource) },
    cartridgesHeldOut: training.length === 0 ? null : report(corrected(training, validation)),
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
  const rows = readRows(values.rows).rows
  const records = loadRecords(values.records ?? [])
  // as verify --params fit-on-training with its default velocity sigma, the only held-out physics run under the salted split
  const fitted = withFit(
    records,
    fitPowders(rows, withoutEstimates(records), interior, { velocitySigma: 0.03 }),
  )
  const run = outcomes(rows, fitted, interior, ['training', 'validation'])
  console.log(JSON.stringify(residualCheck(samplesOf(run, fitted)), null, 2))
}
