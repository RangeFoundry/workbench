import { compareKeys } from '@rangefoundry/schema'
import { nth, percentile } from '@rangefoundry/statistics'
import type { Outcome } from './evaluate.ts'
import { groupBySourceClass, halfWidthOf, isUsed, metricsOf, widthByBarrel } from './metrics.ts'
import type { Records } from './records.ts'
import type { VerifyResult } from './result.ts'
import type { Row } from './rows.ts'

/** Axes of the blocked extrapolation splits on the validation split. */
const extrapolationAxes = ['chargeRatio', 'barrelLength', 'boreDiameter'] as const

/** One of {@link extrapolationAxes}. */
type ExtrapolationAxis = (typeof extrapolationAxes)[number]

/** One held-out validation subset scored against training rows outside it. */
interface SubsetResult {
  interval: VerifyResult['interval']
  scored: Outcome[]
  fit?: NonNullable<VerifyResult['fit']> | undefined
}

/** Scores `held` validation outcomes using only `kept` training outcomes for calibration (and fitting when applicable); null when the split has no usable training rows or cannot be fitted. */
export type SubsetScorer = (
  kept: readonly Outcome[],
  held: readonly Outcome[],
) => SubsetResult | null

/** Chamber land diameter F (mm) of `cartridge`, non-variant, matching `recordLoad`. */
function boreDiameterMm(cartridgeId: string, records: Records) {
  return records.cartridges
    .get(cartridgeId)
    ?.values.find(
      (v) => v.side === 'chamber' && v.symbol === 'F' && !v.variant && v.value !== undefined,
    )?.value
}

/** Value of `axis` for `row`: charge-to-bullet mass ratio (dimensionless), barrel length (mm) or bore diameter F (mm); undefined when the inputs lack it. */
function axisValue(axis: ExtrapolationAxis, row: Row, records: Records): number | undefined {
  if (axis === 'barrelLength') return row.barrel
  if (axis === 'boreDiameter') return boreDiameterMm(row.cartridge, records)
  const mass = records.bullets.get(row.bullet)?.mass.value
  return mass !== undefined && mass > 0 ? row.charge / mass : undefined
}

/** Cutoff rule for the bottom or top 10 % tail of `values`; null when `values` has fewer than two distinct values. */
export function tailRule(values: readonly number[], side: 'bottom' | 'top') {
  if (values.length < 2) return null
  const sorted = values.toSorted((a, b) => a - b)
  const first = nth(sorted, 0)
  const last = nth(sorted, sorted.length - 1)
  if (!(first < last)) return null
  if (side === 'bottom') {
    const threshold = percentile(sorted, 0.1)
    const strict = threshold === last
    return {
      threshold,
      strict,
      isHeld: (x: number) => (strict ? x < threshold : x <= threshold),
    }
  }
  const threshold = percentile(sorted, 0.9)
  const strict = threshold === first
  return { threshold, strict, isHeld: (x: number) => (strict ? x > threshold : x >= threshold) }
}

/** Leave-one-source-out on validation rows: each distinct stated `table` in validation is scored against training rows of other stated sources only, pooled without naming any source; null when no source can be held out. */
export function leaveOneSourceOut(
  training: readonly Outcome[],
  validation: readonly Outcome[],
  score: SubsetScorer,
): VerifyResult['leaveOneSourceOut'] {
  const sources = [
    ...new Set(validation.flatMap((o) => (o.row.table === undefined ? [] : [o.row.table]))),
  ].toSorted(compareKeys)
  const attributedTraining = training.filter((o) => o.row.table !== undefined)
  const folds: SubsetResult[] = []
  let omittedSources = 0
  let omittedRows = 0
  for (const source of sources) {
    const kept = attributedTraining.filter((o) => o.row.table !== source)
    const held = validation.filter((o) => o.row.table === source)
    const res = score(kept, held)
    if (res) folds.push(res)
    else {
      omittedSources += 1
      omittedRows += held.length
    }
  }
  if (folds.length === 0) return null
  const widths = new Map<Outcome, number | null>()
  for (const fold of folds) {
    const widthOf = widthByBarrel(fold.interval.byBarrel)
    for (const o of fold.scored) widths.set(o, widthOf(o))
  }
  const scored = folds.flatMap((f) => f.scored)
  const trainingCount = folds.reduce((n, f) => n + f.interval.trainingRows, 0)
  const widthOf = (o: Outcome) => widths.get(o) ?? null
  return {
    sources: folds.length,
    ...(omittedSources > 0 && { omitted: { sources: omittedSources, rows: omittedRows } }),
    interval: { basis: 'training', trainingRows: trainingCount },
    overall: metricsOf(scored, widthOf),
    bySourceClass: groupBySourceClass(scored, widthOf),
  }
}

/** Inputs of one blocked extrapolation axis split. */
interface AxisSplitInput {
  training: readonly Outcome[]
  validation: readonly Outcome[]
  values: readonly number[]
  valueOf: (o: Outcome) => number | undefined
  score: SubsetScorer
}

/** One blocked 10 % tail (`bottom` or `top`) of `axis`, or null when the axis has no spread, training has no usable row, validation has no row in the tail or a fit refuses the subset. */
function blockedTail(input: AxisSplitInput, side: 'bottom' | 'top') {
  const rule = tailRule(input.values, side)
  if (!rule) return null
  const kept = input.training.filter((o) => {
    const v = input.valueOf(o)
    return v !== undefined && !rule.isHeld(v)
  })
  const held = input.validation.filter((o) => {
    const v = input.valueOf(o)
    return v !== undefined && rule.isHeld(v)
  })
  const res = input.score(kept, held)
  if (!res) return null
  const widthOf = widthByBarrel(res.interval.byBarrel)
  return {
    threshold: rule.threshold,
    ...(rule.strict && { strict: true as const }),
    interval: res.interval,
    overall: metricsOf(res.scored, widthOf),
    bySourceClass: groupBySourceClass(res.scored, widthOf),
    ...(res.fit && { fit: res.fit }),
  }
}

/** Blocked extrapolation splits holding out the bottom and top 10 % of charge ratio, barrel length and bore diameter (cutoffs over used training and validation rows, never test). */
export function extrapolationSplits(
  training: readonly Outcome[],
  validation: readonly Outcome[],
  records: Records,
  score: SubsetScorer,
): NonNullable<VerifyResult['extrapolation']> {
  const axis = (name: ExtrapolationAxis) => {
    const valueOf = (o: Outcome) => axisValue(name, o.row, records)
    const values = [...training, ...validation].filter(isUsed).flatMap((o) => {
      const v = valueOf(o)
      return v !== undefined && Number.isFinite(v) ? [v] : []
    })
    const input = { training, validation, values, valueOf, score }
    return {
      bottom: blockedTail(input, 'bottom'),
      top: blockedTail(input, 'top'),
    }
  }
  return {
    chargeRatio: axis('chargeRatio'),
    barrelLength: axis('barrelLength'),
    boreDiameter: axis('boreDiameter'),
  }
}

/** Scorer that reuses precomputed outcomes (for `--params records`), calibrating the interval on `kept` training outcomes only. */
export const cachedScorer: SubsetScorer = (kept, held) => {
  if (kept.filter(isUsed).length === 0 || held.length === 0) return null
  return { interval: { basis: 'training', ...halfWidthOf(kept) }, scored: [...held] }
}
