import type { Powder } from '@rangefoundry/schema'
import { percentile } from '@rangefoundry/statistics'
import { familyOf } from './unseen.ts'

type Interior = NonNullable<Powder['interior']>
type Field = Interior['fitted'][number]

/** Weight of the pooled center in a family's center, in powders; fixed before any result on real rows. */
const pooling = 5

/** Each fitted field on the scale it is pooled on and back, and whether burn-rate charts order it: log vivacity, log impetus (gamma - 1) E since gammas differ, `form.a` as is since it may be negative. */
const scales: Record<
  Field,
  { of: (i: Interior) => number; set: (i: Interior, x: number) => Interior; charted: boolean }
> = {
  vivacity: {
    charted: true,
    of: (i) => Math.log(i.vivacity.value),
    set: (i, x) => ({ ...i, vivacity: { value: Math.exp(x) } }),
  },
  energy: {
    // left out of the charts: on the catalogue records they raised the P90 error of a powder left out
    charted: false,
    of: (i) => Math.log((i.gamma - 1) * i.energy.value),
    set: (i, x) => ({ ...i, energy: { value: Math.exp(x) / (i.gamma - 1) } }),
  },
  'form.a': {
    charted: false,
    of: (i) => i.burnForm.a.value,
    set: (i, x) => ({ ...i, burnForm: { ...i.burnForm, a: { value: x } } }),
  },
}

/** The median of `values`, at least one. */
const median = (values: readonly number[]) =>
  percentile(
    values.toSorted((a, b) => a - b),
    0.5,
  )

const nitroglycerin = '55-63-0'
const nitrocellulose = '9004-70-0'

/** The base the safety data sheet's composition implies, by CAS number: nitroglycerin listed is double base, nitrocellulose without it single base; undefined otherwise. */
function compositionBase(powder: Powder) {
  const listed = (cas: string) => powder.composition?.some((c) => c.cas === cas && c.max > 0)
  if (listed(nitroglycerin)) return 'double'
  return listed(nitrocellulose) ? 'single' : undefined
}

/** The family a prior pools by: {@link familyOf}, a missing base taken from the composition and a missing grain form `extruded` for a perforated kernel. */
const priorFamily = (powder: Powder) =>
  familyOf({
    propellantBase: powder.propellantBase ?? compositionBase(powder),
    grainForm:
      powder.grainForm ??
      (powder.perforation && powder.perforation !== 'none' ? 'extruded' : undefined),
  })

/** The key of a burn-rate chart: its maker and edition. */
const chartKey = (chart: { manufacturer: string; edition: string }) =>
  JSON.stringify([chart.manufacturer, chart.edition])

type Point = { id: string; position: number; value: number }

/** The value at chart position `at`: the median of the points at `at`, else interpolated linearly between the medians at the nearest positions below and above it, else the median at the one side; `points` holds one at least. */
function valueAt(points: readonly Point[], at: number) {
  const medianAt = (position: number) =>
    median(points.filter((n) => n.position === position).map((n) => n.value))
  const positions = points.map((n) => n.position)
  const low = Math.max(...positions.filter((x) => x <= at))
  const high = Math.min(...positions.filter((x) => x >= at))
  if (!Number.isFinite(low)) return medianAt(high)
  if (!Number.isFinite(high) || low === high) return medianAt(low)
  const [l, h] = [medianAt(low), medianAt(high)]
  return l + ((h - l) * (at - low)) / (high - low)
}

/** Families that name no base and no grain form pool nothing of their own. */
const unnamed = new Set([familyOf({}), familyOf(undefined)])

/** The median of `members` pulled toward `all` by {@link pooling} powders; `all` without a member. */
const pooled = (members: readonly number[], all: number) =>
  members.length === 0
    ? all
    : (members.length * median(members) + pooling * all) / (members.length + pooling)

type Member = { id: string; powder: Powder; interior: Interior; family: string }

/** The estimate of the field `of` of `powder` from `pool`, as {@link familyPriorPowder} describes it. */
function fieldEstimate(
  powder: Powder,
  pool: readonly Member[],
  { of, charted }: (typeof scales)[Field],
) {
  const family = priorFamily(powder)
  const ofFamily = <T extends { family: string }>(list: readonly T[]) =>
    unnamed.has(family) ? [] : list.filter((m) => m.family === family)
  const charts = new Map<string, Point[]>()
  for (const m of pool)
    for (const e of m.powder.burnRateCharts ?? []) {
      const key = chartKey(e.chart)
      charts.set(key, [
        ...(charts.get(key) ?? []),
        { id: m.id, position: e.position, value: of(m.interior) },
      ])
    }
  // the median over its charts of the values of the pool without `id`, undefined without one
  const chartValue = (p: Powder, id?: string) => {
    const values = (p.burnRateCharts ?? []).flatMap((e) => {
      const points = (charts.get(chartKey(e.chart)) ?? []).filter((n) => n.id !== id)
      return points.length === 0 ? [] : [valueAt(points, e.position)]
    })
    return values.length === 0 ? undefined : median(values)
  }
  const chart = charted ? chartValue(powder) : undefined
  if (chart === undefined) {
    const values = pool.map((m) => ({ family: m.family, value: of(m.interior) }))
    return pooled(
      ofFamily(values).map((v) => v.value),
      median(values.map((v) => v.value)),
    )
  }
  // what grain form and base add at one place on the charts, which order powders of all families together
  const offsets = pool.flatMap((m) => {
    const value = chartValue(m.powder, m.id)
    return value === undefined ? [] : [{ family: m.family, value: of(m.interior) - value }]
  })
  if (offsets.length === 0) return chart
  return (
    chart +
    pooled(
      ofFamily(offsets).map((o) => o.value),
      median(offsets.map((o) => o.value)),
    )
  )
}

/** Each field its fit moved (`interior.fitted`) estimated from `others` with interior parameters: its vivacity on the burn-rate charts it is on, the median of the other powders' values interpolated to its position, plus its family's offset from such chart values (the median offset of its family's powders pulled toward that of all by {@link pooling} powders); its other fields and a vivacity without a chart neighbour, the median of its family pulled toward the median of all; its fixed inputs stay its own; undefined without `interior` or without another powder that has one. */
export function familyPriorPowder(powder: Powder, others: readonly Powder[]): Powder | undefined {
  const own = powder.interior
  const pool = others.flatMap((p): Member[] =>
    p.interior && p.id !== powder.id
      ? [{ id: p.id, powder: p, interior: p.interior, family: priorFamily(p) }]
      : [],
  )
  if (!own || pool.length === 0) return undefined
  let interior = own
  for (const field of own.fitted) {
    interior = scales[field].set(interior, fieldEstimate(powder, pool, scales[field]))
  }
  return { ...powder, interior }
}

/** The pressure range of a powder without a fit: `range` (Pa or bar, 0 <= low <= high) widened by `error`, the measured relative pressure error |model - printed| / printed of such powders, so it never narrows; its high end unbounded from an error of 1. */
export function widenedRange(range: { low: number; high: number }, error: number) {
  if (!(Number.isFinite(error) && error >= 0))
    throw new RangeError(`the widening error must be finite and at least 0, not ${error}`)
  if (!(range.low >= 0 && range.high >= range.low))
    throw new RangeError(
      `a pressure range needs 0 <= low <= high, not ${range.low} to ${range.high}`,
    )
  return { low: range.low / (1 + error), high: error < 1 ? range.high / (1 - error) : Infinity }
}
