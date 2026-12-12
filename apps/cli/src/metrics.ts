import { handgunBarrelLengthLimit } from '@rangefoundry/ballistics'
import { compareKeys, fromSi } from '@rangefoundry/schema'
import { chiSquareCdf, percentile } from '@rangefoundry/statistics'
import type { Outcome } from './evaluate.ts'
import { reasons } from './evaluate.ts'
import { basisOf } from './fit.ts'
import type { Change, Evaluation, Metrics } from './result.ts'
import { type SourceClass, sourceClasses, sourceClassOf } from './rows.ts'

type Used = Outcome & { prediction: { velocity: number; pressure: number } }

/** Whether the model gave a result for the row. */
export const isUsed = (o: Outcome): o is Used => 'velocity' in o.prediction

/** Relative error of the model's velocity against the printed one, signed: (model - printed) / printed. */
export const signedVelocityError = (o: Used) => (o.prediction.velocity - o.row.velocity) / o.row.velocity

const velocityError = (o: Used) => Math.abs(signedVelocityError(o))

/** Distance of the printed velocity from the model's, as a share of the model's: inside the band model * (1 +/- h) when at most h. */
const bandDistance = (o: Used) => Math.abs(o.prediction.velocity - o.row.velocity) / o.prediction.velocity

/** Relative error of the model's peak pressure against the printed one in bar, signed as the velocity's; undefined without a printed one. */
export const signedPressureError = (o: Used) =>
  o.row.pressure === undefined
    ? undefined
    : (fromSi('pressure', o.prediction.pressure) - o.row.pressure) / o.row.pressure

const pressureError = (o: Used) => {
  const error = signedPressureError(o)
  return error === undefined ? undefined : Math.abs(error)
}

/** Percentile `q` (0 to 1) of `values`, at least one. */
const percentileOf = (values: readonly number[], q: number) =>
  percentile(
    values.toSorted((a, b) => a - b),
    q,
  )

/** The median and the P90 of `errors`, at least one. */
const summary = (errors: readonly number[]) => ({
  median: percentileOf(errors, 0.5),
  p90: percentileOf(errors, 0.9),
})

const stats = (errors: readonly number[]) => (errors.length === 0 ? null : summary(errors))

/** The classes of {@link barrelClassOf}. */
export const barrelClasses = ['handgun', 'rifle'] as const

/** One of {@link barrelClasses}. */
export type BarrelClass = (typeof barrelClasses)[number]

/** The class of a barrel length in mm: `handgun` under `handgunBarrelLengthLimit`, the limit of the start-pressure rule, else `rifle`; undefined without a length. */
export function barrelClassOf(barrel: number | undefined): BarrelClass | undefined {
  if (barrel === undefined) return undefined
  return barrel < handgunBarrelLengthLimit * 1000 ? 'handgun' : 'rifle'
}

/** `valueOf` of the rows of each barrel class in `used`; a class without a row is left out. */
const perBarrel = <T>(used: readonly Used[], valueOf: (rows: Used[]) => T) =>
  Object.fromEntries(
    barrelClasses.flatMap((barrel) => {
      const rows = used.filter((o) => barrelClassOf(o.row.barrel) === barrel)
      return rows.length > 0 ? [[barrel, valueOf(rows)] as const] : []
    }),
  )

/** The velocity and pressure errors of `used`. */
function errorsOf(used: readonly Used[]) {
  const pressure = used.flatMap((o) => pressureError(o) ?? [])
  const pressureStats = stats(pressure)
  return {
    velocity: stats(used.map(velocityError)),
    pressure: pressureStats && { ...pressureStats, rows: pressure.length },
  }
}

/** The half width of the 90 % interval per barrel class: the 90th percentile of the band distance of the used `training` rows of the class, the distance the coverage tests. */
export function halfWidthOf(training: readonly Outcome[]) {
  const used = training.filter(isUsed)
  return {
    byBarrel: perBarrel(used, (rows) => ({
      halfWidth: percentileOf(rows.map(bandDistance), 0.9),
      trainingRows: rows.length,
    })),
    trainingRows: used.length,
  }
}

/** The half widths per class of {@link halfWidthOf}. */
type HalfWidths = { readonly [barrel in BarrelClass]?: { readonly halfWidth: number } }

/** The half width of the class of a row under `byBarrel`; null for a class without one. */
export const widthByBarrel =
  (byBarrel: HalfWidths = {}) =>
  (o: Outcome) => {
    const barrel = barrelClassOf(o.row.barrel)
    return (barrel && byBarrel[barrel]?.halfWidth) ?? null
  }

/** The half width for every row, or per row: that of its class, in a cross-validation that of its class in its fold. */
export type HalfWidth = number | null | ((o: Outcome) => number | null)

/** Least-squares slope of `y` on `x`; the `x` values hold at least two distinct values. */
function slopeOf(points: readonly (readonly [number, number])[]) {
  const mean = (i: 0 | 1) => points.reduce((sum, p) => sum + p[i], 0) / points.length
  const [mx, my] = [mean(0), mean(1)]
  let sxy = 0
  let sxx = 0
  for (const [x, y] of points) {
    sxy += (x - mx) * (y - my)
    sxx += (x - mx) ** 2
  }
  return sxy / sxx
}

/** One quantity of {@link elasticityOf} for the rows of each group: model and printed value of a row, both above 0. */
function quantityElasticity(
  groups: readonly Used[][],
  values: (o: Used) => readonly [model: number, printed: number] | undefined,
) {
  const model: number[] = []
  const printed: number[] = []
  for (const rows of groups) {
    const points = rows.flatMap((o) => {
      const v = values(o)
      return v ? [{ x: Math.log(o.row.charge), model: Math.log(v[0]), printed: Math.log(v[1]) }] : []
    })
    if (new Set(points.map((p) => p.x)).size < 3) continue
    model.push(slopeOf(points.map((p) => [p.x, p.model])))
    printed.push(slopeOf(points.map((p) => [p.x, p.printed])))
  }
  if (model.length === 0) return null
  const m = percentileOf(model, 0.5)
  const p = percentileOf(printed, 0.5)
  return { model: m, printed: p, ratio: p > 0 ? m / p : null, groups: model.length }
}

/** Groups used rows into charge ladders by cartridge, bullet, powder and table. */
function elasticityGroups(used: readonly Used[]): Used[][] {
  const groups = new Map<string, Used[]>()
  for (const o of used) {
    const key = JSON.stringify([
      o.row.cartridge,
      o.row.bullet,
      // a stand-in id names only the mass, so two printed bullets of one mass would share a ladder
      o.row.bulletMass === undefined ? null : o.row.printedBullet,
      o.row.powder,
      o.row.table ?? 'unstated',
    ])
    const list = groups.get(key) ?? []
    list.push(o)
    groups.set(key, list)
  }
  return [...groups.values()]
}

/** Number of used rows that belong to velocity charge ladders of at least three distinct charges. */
export function elasticityVelocityRows(outcomes: readonly Outcome[]): number {
  let rows = 0
  for (const group of elasticityGroups(outcomes.filter(isUsed))) {
    if (new Set(group.map((o) => Math.log(o.row.charge))).size >= 3) rows += group.length
  }
  return rows
}

/** The charge elasticity of `used`: per group of one cartridge, bullet (of a stand-in also its printed text), powder and table (`unstated` without one) with at least three distinct charges, the slope of ln value on ln charge of the model and of the printed values, and the median over the groups. */
function elasticityOf(used: readonly Used[]) {
  const list = elasticityGroups(used)
  return {
    velocity: quantityElasticity(list, (o) => [o.prediction.velocity, o.row.velocity]),
    pressure: quantityElasticity(list, (o) =>
      o.row.pressure !== undefined && o.prediction.pressure > 0 ? [o.prediction.pressure, o.row.pressure] : undefined,
    ),
  }
}

/** Half width of the central 90 % normal interval, in standard deviations (Phi^-1(0.95)). */
const centralNinetySigmas = 1.6448536269514722

/** Decile bins of the probability integral transform histogram. */
const pitBins = 10

/** Standard normal CDF via the chi-square CDF with one degree of freedom. */
const normalCdf = (z: number) => 0.5 * (1 + Math.sign(z) * chiSquareCdf(z * z, 1))

/** Probability integral transform of `o` under the normal whose central 90 % interval is model * (1 +/- halfWidth). */
function pitOf(o: Used, halfWidth: number) {
  const diff = o.row.velocity - o.prediction.velocity
  if (halfWidth <= 0) {
    if (diff === 0) return 0.5
    return diff > 0 ? 1 : 0
  }
  return normalCdf((centralNinetySigmas * diff) / (o.prediction.velocity * halfWidth))
}

/** Share of `used` in each of ten PIT decile bins [0, 0.1) to [0.9, 1.0]; every row has a non-null half width. */
function pitHistogram(used: readonly Used[], widthOf: (o: Outcome) => number | null) {
  const counts = Array.from({ length: pitBins }, () => 0)
  for (const o of used) {
    const width = widthOf(o)
    if (width === null) continue
    const bin = Math.min(pitBins - 1, Math.max(0, Math.floor(pitOf(o, width) * pitBins)))
    counts[bin] = (counts[bin] ?? 0) + 1
  }
  return counts.map((n) => n / used.length)
}

/** The metrics of a group of rows; `halfWidth` is the interval of {@link halfWidthOf}, coverage null when a used row has none. */
export function metricsOf(items: readonly Outcome[], halfWidth: HalfWidth): Metrics {
  const used = items.filter(isUsed)
  const widthOf = typeof halfWidth === 'function' ? halfWidth : () => halfWidth
  const covered = used.filter((o) => {
    const width = widthOf(o)
    return width !== null && bandDistance(o) <= width
  })
  const bases = new Map<string, number[]>()
  for (const o of used) {
    const error = pressureError(o)
    if (error === undefined) continue
    const basis = basisOf(o.row)
    bases.set(basis, [...(bases.get(basis) ?? []), error])
  }
  return {
    rows: {
      inSplit: items.length,
      used: used.length,
      notUsed: Object.fromEntries(
        reasons.flatMap((reason) => {
          const n = items.filter((o) => 'reason' in o.prediction && o.prediction.reason === reason)
          return n.length > 0 ? [[reason, n.length]] : []
        }),
      ),
    },
    ...errorsOf(used),
    byBarrel: perBarrel(used, (rows) => ({ rows: rows.length, ...errorsOf(rows) })),
    pressureByBasis: Object.fromEntries(
      [...bases]
        .toSorted(([a], [b]) => compareKeys(a, b))
        .map(([basis, errors]) => [basis, { ...summary(errors), rows: errors.length }]),
    ),
    interval:
      used.length === 0 || used.some((o) => widthOf(o) === null)
        ? null
        : { coverage: covered.length / used.length, pit: pitHistogram(used, widthOf) },
    elasticity: elasticityOf(used),
  }
}

/** One-sided 90 % split conformal bound of printed over model peak pressure, minus 1, over sources (each `table` label, and one source for all rows without one): each source scores the largest value of its rows, and the bound is the ceil((n + 1) 0.9)-th smallest of the n scores, null with fewer than 9 sources; only rows that print a pressure in bar with a model peak above 0 count, null without one. */
function pressureBoundOf(items: readonly Outcome[]) {
  const scores = new Map<string | undefined, number>()
  let rows = 0
  for (const o of items.filter(isUsed)) {
    if (o.row.pressure === undefined || !(o.prediction.pressure > 0)) continue
    const r = o.row.pressure / fromSi('pressure', o.prediction.pressure) - 1
    const source = o.row.table
    scores.set(source, Math.max(scores.get(source) ?? r, r))
    rows++
  }
  if (rows === 0) return null
  const sorted = [...scores.values()].toSorted((a, b) => a - b)
  // integer arithmetic, so a whole (n + 1) 0.9 is not rounded up by the float
  const rank = Math.ceil(((sorted.length + 1) * 9) / 10)
  return { upper: sorted[rank - 1] ?? null, rank, rows, sources: sorted.length }
}

/** {@link pressureBoundOf} of `items`, all together and per source class present. */
export const pressureBoundsOf = (items: readonly Outcome[]) => ({
  overall: pressureBoundOf(items),
  bySourceClass: perSourceClass(items, pressureBoundOf),
})

/** The groups of `items` by `key`, each with its metrics. */
function grouped(items: readonly Outcome[], key: (o: Outcome) => string, halfWidth: HalfWidth) {
  const groups = new Map<string, Outcome[]>()
  for (const o of items) {
    const list = groups.get(key(o)) ?? []
    list.push(o)
    groups.set(key(o), list)
  }
  return Object.fromEntries(
    [...groups].toSorted(([a], [b]) => compareKeys(a, b)).map(([name, list]) => [name, metricsOf(list, halfWidth)]),
  )
}

/** The ways `--group-by` can group the rows of a result. */
export const groupings = ['powder', 'family', 'cartridge', 'bullet', 'construction'] as const

/** One of {@link groupings}. */
export type Grouping = (typeof groupings)[number]

const keyOf: Record<Grouping, (o: Outcome) => string> = {
  powder: (o) => o.row.powder,
  family: (o) => o.family,
  cartridge: (o) => o.row.cartridge,
  bullet: (o) => o.row.bullet,
  construction: (o) => o.construction,
}

/** `valueOf` of the rows of `items` per source class present (`maker-tested`, `independent`, `other`), in canonical order. */
function perSourceClass<T>(
  items: readonly Outcome[],
  valueOf: (list: Outcome[]) => T,
): Partial<Record<SourceClass, T>> {
  const entries: [SourceClass, T][] = []
  for (const cls of sourceClasses) {
    const list = items.filter((o) => sourceClassOf(o.row) === cls)
    if (list.length > 0) entries.push([cls, valueOf(list)])
  }
  return Object.fromEntries(entries) as Partial<Record<SourceClass, T>>
}

/** The metrics of `items` per source class present, in canonical order. */
export const groupBySourceClass = (items: readonly Outcome[], halfWidth: HalfWidth) =>
  perSourceClass(items, (list) => metricsOf(list, halfWidth))

/** The metrics of the rows of `split`, all together and by source class, family, powder and `by`. */
export function groupsOf(split: readonly Outcome[], halfWidth: HalfWidth, by?: Grouping) {
  return {
    overall: metricsOf(split, halfWidth),
    bySourceClass: groupBySourceClass(split, halfWidth),
    byFamily: grouped(split, keyOf.family, halfWidth),
    byPowder: grouped(split, keyOf.powder, halfWidth),
    ...(by && { grouped: { by, groups: grouped(split, keyOf[by], halfWidth) } }),
  }
}

/** What one model gave on the rows of `split`, with the interval calibrated on `training`. */
export function evaluate(
  split: readonly Outcome[],
  training: readonly Outcome[],
  by?: Grouping,
): Omit<Evaluation, 'model' | 'modelVersion'> {
  const { byBarrel, trainingRows } = halfWidthOf(training)
  return {
    interval: { basis: 'training', byBarrel, trainingRows },
    ...groupsOf(split, widthByBarrel(byBarrel), by),
  }
}

const difference = (a: number | undefined, b: number | undefined) => (a === undefined || b === undefined ? null : b - a)

/** The change of every metric from `baseline` to `candidate`. */
export function changeOf(baseline: Metrics | undefined, candidate: Metrics | undefined): Change {
  const change = (pick: (m: Metrics) => number | undefined) =>
    difference(baseline && pick(baseline), candidate && pick(candidate))
  return {
    usedRows: (candidate?.rows.used ?? 0) - (baseline?.rows.used ?? 0),
    velocityMedian: change((m) => m.velocity?.median),
    velocityP90: change((m) => m.velocity?.p90),
    pressureMedian: change((m) => m.pressure?.median),
    pressureP90: change((m) => m.pressure?.p90),
    intervalCoverage: change((m) => m.interval?.coverage),
  }
}
