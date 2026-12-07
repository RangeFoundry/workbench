/** Mean with its Student t interval, sample standard deviation, extreme spread and the chi-square interval of the standard deviation (the one-axis form of "Confidence intervals by shot count"), and the shot counts for a stated interval width (`apps/docs/docs/models/groups.md`, "Velocity strings"); velocities in m/s. */

import { chiSquareQuantile } from './chi-square.ts'
import type { Interval } from './interval.ts'
import { need } from './issue.ts'
import { studentTwoSidedQuantile } from './student-t.ts'

/** Level of the intervals when none is given. */
const defaultLevel = 0.95

/** Fewest shots with an interval of the mean. */
const minimumMeanIntervalShots = 2

/** Fewest shots with an interval of the standard deviation. */
const minimumIntervalShots = 3

/** Most shots `shotsNeeded` searches: a narrower interval is refused. */
const shotLimit = 100_000

/** Values of one string of velocities, m/s. */
export interface VelocityStatistics {
  /** Shots in the statistics. */
  count: number
  mean: number
  /** Sample standard deviation, divisor n - 1; present from 2 shots. */
  standardDeviation?: number
  /** Largest minus smallest velocity. */
  extremeSpread: number
  min: number
  max: number
  /** Two-sided level of `meanInterval` and `standardDeviationInterval`, in (0, 1). */
  confidenceLevel: number
  /** Student t interval of the population mean; present from 2 shots, valid for normally distributed velocities. */
  meanInterval?: Interval
  /** Chi-square interval of the population standard deviation; present from 3 shots, valid for normally distributed velocities. */
  standardDeviationInterval?: Interval
}

/** Limits of the interval of the standard deviation as multiples of the sample value, n >= 2 shots. */
function intervalFactors(n: number, level: number): Interval {
  const tail = (1 - level) / 2
  const nu = n - 1
  return {
    lower: Math.sqrt(nu / chiSquareQuantile(1 - tail, nu)),
    upper: Math.sqrt(nu / chiSquareQuantile(tail, nu)),
  }
}

/** Half-width of the interval of the mean as a multiple of the sample standard deviation, n >= 2 shots: t / sqrt(n). */
function meanHalfWidthFactor(n: number, level: number): number {
  return studentTwoSidedQuantile(level, n - 1) / Math.sqrt(n)
}

/** Of the velocities of one string, m/s, finite values, `undefined` for no shot; the mean's interval is the mean plus and minus t s / sqrt(n), t the two-sided Student t quantile of `level` at n - 1 degrees of freedom; the standard deviation's interval is sqrt((n - 1) s^2 / chi-square) at the two chi-square quantiles of `level` (two-sided, in (0, 1), default 0.95). */
export function velocityStatistics(
  velocities: readonly number[],
  level: number = defaultLevel,
): VelocityStatistics | undefined {
  need(level > 0 && level < 1, { code: 'confidenceLevelOutsideUnit', params: {} })
  need(velocities.every(Number.isFinite), { code: 'velocitiesNotFinite', params: {} })
  const n = velocities.length
  if (n === 0) return undefined
  const mean = velocities.reduce((a, x) => a + x, 0) / n
  const min = velocities.reduce((a, x) => Math.min(a, x), Number.POSITIVE_INFINITY)
  const max = velocities.reduce((a, x) => Math.max(a, x), Number.NEGATIVE_INFINITY)
  const out: VelocityStatistics = {
    count: n,
    mean,
    extremeSpread: max - min,
    min,
    max,
    confidenceLevel: level,
  }
  if (n < 2) return out
  const sd = Math.sqrt(velocities.reduce((a, x) => a + (x - mean) ** 2, 0) / (n - 1))
  out.standardDeviation = sd
  const halfWidth = meanHalfWidthFactor(n, level) * sd
  out.meanInterval = { lower: mean - halfWidth, upper: mean + halfWidth }
  if (n >= minimumIntervalShots) {
    const f = intervalFactors(n, level)
    out.standardDeviationInterval = { lower: f.lower * sd, upper: f.upper * sd }
  }
  return out
}

/** The smallest shot count from `fewest` for which `narrow`, which holds from some count on, holds: doubling, then bisection. */
function firstNarrow(
  relativeHalfWidth: number,
  level: number,
  fewest: number,
  narrow: (n: number) => boolean,
): number {
  need(level > 0 && level < 1, { code: 'confidenceLevelOutsideUnit', params: {} })
  need(relativeHalfWidth >= 0.01, { code: 'relativeHalfWidthBelowMinimum', params: {} })
  let hi = fewest
  while (!narrow(hi) && hi < shotLimit) hi = Math.min(hi * 2, shotLimit)
  need(narrow(hi), { code: 'relativeHalfWidthOutOfReach', params: {} })
  let lo = Math.max(fewest, hi / 2)
  // narrow(hi) holds; find the first n in (lo, hi] that holds
  if (narrow(lo)) return lo
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2)
    if (narrow(mid)) hi = mid
    else lo = mid
  }
  return hi
}

/** The half-width is (upper - lower) / 2 over the sample value, at `level` (default 0.95), and falls with the shot count; at least 3 shots, `relativeHalfWidth` from 0.01 up. */
export function shotsNeeded(relativeHalfWidth: number, level: number = defaultLevel): number {
  return firstNarrow(relativeHalfWidth, level, minimumIntervalShots, (n) => {
    const f = intervalFactors(n, level)
    return (f.upper - f.lower) / 2 <= relativeHalfWidth
  })
}

/** Shots for an interval of the mean whose half-width, the margin t s / sqrt(n), is at most `relativeHalfWidth` times the standard deviation s, at `level` (default 0.95); at least 2 shots, `relativeHalfWidth` from 0.01 up. */
export function meanShotsNeeded(relativeHalfWidth: number, level: number = defaultLevel): number {
  return firstNarrow(
    relativeHalfWidth,
    level,
    minimumMeanIntervalShots,
    (n) => meanHalfWidthFactor(n, level) <= relativeHalfWidth,
  )
}
