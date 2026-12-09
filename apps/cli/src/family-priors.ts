import type { Powder } from '@rangefoundry/schema'
import { percentile } from '@rangefoundry/statistics'
import { familyOf } from './unseen.ts'

type Interior = NonNullable<Powder['interior']>
type Field = Interior['fitted'][number]

/** Weight of the pooled center in a family's center, in powders; fixed before any result on real rows. */
const pooling = 5

/** Each fitted field on the scale it is pooled on and back: log vivacity, log impetus (gamma - 1) E since gammas differ, `form.a` as is since it may be negative. */
const scales: Record<
  Field,
  { of: (i: Interior) => number; set: (i: Interior, x: number) => Interior }
> = {
  vivacity: {
    of: (i) => Math.log(i.vivacity.value),
    set: (i, x) => ({ ...i, vivacity: { value: Math.exp(x) } }),
  },
  energy: {
    of: (i) => Math.log((i.gamma - 1) * i.energy.value),
    set: (i, x) => ({ ...i, energy: { value: Math.exp(x) / (i.gamma - 1) } }),
  },
  'form.a': {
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

type Neighbour = { position: number; residual: number }

/** The residual at chart position `at`: the median of the neighbours at `at`, else interpolated linearly between the medians at the nearest positions below and above it, else the median at the one side; `list` holds one at least. */
function chartResidual(list: readonly Neighbour[], at: number) {
  const residualAt = (position: number) =>
    median(list.filter((n) => n.position === position).map((n) => n.residual))
  const positions = list.map((n) => n.position)
  const low = Math.max(...positions.filter((x) => x <= at))
  const high = Math.min(...positions.filter((x) => x >= at))
  if (!Number.isFinite(low)) return residualAt(high)
  if (!Number.isFinite(high) || low === high) return residualAt(low)
  const [l, h] = [residualAt(low), residualAt(high)]
  return l + ((h - l) * (at - low)) / (high - low)
}

/** Families that name no base and no grain form pool nothing of their own. */
const unnamed = new Set([familyOf({}), familyOf(undefined)])

/** Each field its fit moved (`interior.fitted`) estimated from `others` with interior parameters: the median of its family pulled toward the median of all by {@link pooling} powders, plus the median over the burn-rate charts it is on of its chart neighbours' residuals from their own family's center, interpolated by position; its fixed inputs stay its own; undefined without `interior` or without another powder that has one. */
export function familyPriorPowder(powder: Powder, others: readonly Powder[]): Powder | undefined {
  const own = powder.interior
  const pool = others.flatMap((p) =>
    p.interior && p.id !== powder.id
      ? [{ powder: p, interior: p.interior, family: priorFamily(p) }]
      : [],
  )
  if (!own || pool.length === 0) return undefined
  let interior = own
  for (const field of own.fitted) {
    const { of, set } = scales[field]
    const all = median(pool.map((p) => of(p.interior)))
    const centers = new Map<string, number>()
    const centerOf = (family: string) => {
      const known = centers.get(family)
      if (known !== undefined) return known
      const members = unnamed.has(family)
        ? []
        : pool.filter((p) => p.family === family).map((p) => of(p.interior))
      const center =
        members.length === 0
          ? all
          : (members.length * median(members) + pooling * all) / (members.length + pooling)
      centers.set(family, center)
      return center
    }
    const offsets = (powder.burnRateCharts ?? []).flatMap((entry) => {
      const key = chartKey(entry.chart)
      const list = pool.flatMap((p) => {
        const at = p.powder.burnRateCharts?.find((e) => chartKey(e.chart) === key)
        return at ? [{ position: at.position, residual: of(p.interior) - centerOf(p.family) }] : []
      })
      return list.length === 0 ? [] : [chartResidual(list, entry.position)]
    })
    const offset = offsets.length === 0 ? 0 : median(offsets)
    interior = set(interior, centerOf(priorFamily(powder)) + offset)
  }
  return { ...powder, interior }
}

/** The pressure range of a powder without a fit: `range` widened by `error`, the measured relative pressure error |model - printed| / printed of such powders, so it never narrows; its high end unbounded from an error of 1. */
export function widenedRange(range: { low: number; high: number }, error: number) {
  if (!(Number.isFinite(error) && error >= 0))
    throw new RangeError(`the widening error must be finite and at least 0, not ${error}`)
  return { low: range.low / (1 + error), high: error < 1 ? range.high / (1 - error) : Infinity }
}
