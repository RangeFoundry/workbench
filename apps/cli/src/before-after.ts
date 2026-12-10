import type { Outcome } from './evaluate.ts'
import { barrelClasses, barrelClassOf, isUsed, metricsOf } from './metrics.ts'
import { sourceClasses, sourceClassOf } from './rows.ts'

/** Fewest rows a printed median, P90 or coverage stands on, so that no group stands for a row. */
export const fewestRows = 5

/** `outcome` not used for `reason`. */
export const notUsed = (outcome: Outcome, reason: Outcome['prediction']) => ({
  ...outcome,
  prediction: reason,
})

/** Which estimate alone refused a row, null where both or neither did. */
function refusedAlone(before: Outcome, after: Outcome) {
  if (isUsed(before) === isUsed(after)) return null
  return isUsed(before) ? ('after' as const) : ('before' as const)
}

/** The outcomes of the same rows `before` and `after` a change, by position: a row either one refuses counts as not used by both, with the first reason; `own` is the after outcome as it is, and `alone` names the side that alone refused a row. */
export function pairOutcomes(before: readonly Outcome[], after: readonly Outcome[]) {
  return before.flatMap((b, i) => {
    const a = after[i]
    if (!a) return []
    const refused = [b, a].find((o) => !isUsed(o))
    // a row one estimate alone refuses is counted, so that dropping it for both hides no refusal
    const alone = refusedAlone(b, a)
    return refused
      ? [{ before: notUsed(b, refused.prediction), after: notUsed(a, refused.prediction), alone, own: a }]
      : [{ before: b, after: a, alone, own: a }]
  })
}

/** One row of {@link pairOutcomes}. */
export type Paired = ReturnType<typeof pairOutcomes>[number]

/** The median and P90 of `metrics` and its velocity charge elasticity ratio, null on fewer than {@link fewestRows} rows. */
const shown = (metrics: ReturnType<typeof metricsOf>) => ({
  velocity: metrics.rows.used >= fewestRows ? metrics.velocity : null,
  pressure: (metrics.pressure?.rows ?? 0) >= fewestRows ? metrics.pressure : null,
  elasticity: metrics.rows.used >= fewestRows ? (metrics.elasticity?.velocity?.ratio ?? null) : null,
})

/** The rows and the before and after errors of `paired`. */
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

/** {@link groupOf} of the rows of each key `keyOf` gives among `keys`, a key without a row left out. */
export function groupsBy<K extends string>(
  paired: readonly Paired[],
  keys: readonly K[],
  keyOf: (p: Paired) => K | undefined,
) {
  const groups: Partial<Record<K, ReturnType<typeof groupOf>>> = {}
  for (const k of keys) {
    const list = paired.filter((p) => keyOf(p) === k)
    if (list.length > 0) groups[k] = groupOf(list)
  }
  return groups
}

/** All rows, those of each source class and those of each barrel class present, each as {@link groupOf}. */
export function groupsOf(paired: readonly Paired[]) {
  return {
    all: groupOf(paired),
    bySourceClass: groupsBy(paired, sourceClasses, (p) => sourceClassOf(p.after.row)),
    byBarrel: groupsBy(paired, barrelClasses, (p) => barrelClassOf(p.after.row.barrel)),
  }
}

/** A median and P90 error, if printed. */
type Errors = { median: number; p90: number } | null | undefined

/** What the adoption rule reads of the source classes: per class the velocity errors before and after. */
export type ClassErrors = Readonly<
  Record<string, { before: { velocity: Errors }; after: { velocity: Errors } } | undefined>
>

/** The velocity part of the adoption rule of the validation page: the `after` median error at least 0.1 percentage points below the `before` one and the `after` P90 not above it; null when either side has no numbers. */
export function lowersVelocity(before: Errors, after: Errors) {
  if (!before || !after) return null
  return after.median <= before.median - 0.001 && after.p90 <= before.p90
}

/** The elasticity part of the adoption rule: the `after` velocity charge elasticity ratio no more than 0.05 further from 1 than the `before` one; true where either side has none. */
export const keepsElasticity = (before: number | null | undefined, after: number | null | undefined) =>
  before == null || after == null || Math.abs(after - 1) - Math.abs(before - 1) <= 0.05

/** The per-class part of the adoption rule of the validation page: {@link lowersVelocity} for both `maker-tested` and `independent`; null when either class has no numbers. */
export function classesGain(classes: ClassErrors) {
  const decided = (['maker-tested', 'independent'] as const).map((c) =>
    lowersVelocity(classes[c]?.before.velocity, classes[c]?.after.velocity),
  )
  return decided.includes(null) ? null : decided.every(Boolean)
}
