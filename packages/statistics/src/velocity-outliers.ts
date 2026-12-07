/** Advice on single shots of a velocity string: Grubbs' two-sided test at 5 % and the standard deviation without each shot (`apps/docs/docs/models/groups.md`, "Outlier advice"); nothing is excluded, velocities in m/s. */

import { nth } from './errors.ts'
import { studentTwoSidedQuantile } from './student-t.ts'
import { velocityStatistics } from './velocity-statistics.ts'

/** Significance level of Grubbs' test. */
const grubbsAlpha = 0.05

/** Fewest shots for either advice. */
const minimumShots = 3

/** Grubbs' test on the shot farthest from the mean. */
export interface GrubbsAdvice {
  /** Index of the shot farthest from the mean; the first one on a tie. */
  index: number
  /** G: its distance from the mean over the sample standard deviation. */
  statistic: number
  /** Critical value of G at 5 % for this shot count. */
  critical: number
  /** Whether G exceeds the critical value: the shot may be an outlier of a normal string. */
  outlier: boolean
}

/** A shot and the sample standard deviation of the string without it. */
export interface ShotInfluence {
  /** Index of the shot in the string. */
  index: number
  /** Sample standard deviation of the other shots, m/s. */
  standardDeviationWithout: number
}

/** G_crit = (n - 1) / sqrt(n) sqrt(t^2 / (n - 2 + t^2)), t the upper alpha / (2n) quantile of Student t with n - 2 degrees of freedom (NIST/SEMATECH 1.3.5.17.1). */
function grubbsCritical(n: number): number {
  const t = studentTwoSidedQuantile(1 - grubbsAlpha / n, n - 2)
  return ((n - 1) / Math.sqrt(n)) * Math.sqrt(t ** 2 / (n - 2 + t ** 2))
}

/** Of the finite velocities of one string; `undefined` below 3 shots or for a string of one velocity. */
export function grubbsTest(velocities: readonly number[]): GrubbsAdvice | undefined {
  const s = velocityStatistics(velocities)
  const sd = s?.standardDeviation
  // the extreme spread, not the deviation, is exactly 0 for one velocity: a rounded mean leaves noise in the deviation
  if (!s || s.count < minimumShots || !sd || s.extremeSpread === 0) return undefined
  let index = 0
  velocities.forEach((v, i) => {
    if (Math.abs(v - s.mean) > Math.abs(nth(velocities, index) - s.mean)) index = i
  })
  const statistic = Math.abs(nth(velocities, index) - s.mean) / sd
  const critical = grubbsCritical(s.count)
  return { index, statistic, critical, outlier: statistic > critical }
}

/** Of the finite velocities of one string, each shot with the standard deviation of the others, lowest first, so the first shot raises the standard deviation most; empty below 3 shots or for a string of one velocity. */
export function standardDeviationInfluence(velocities: readonly number[]): ShotInfluence[] {
  const all = velocityStatistics(velocities)
  if (!all || all.count < minimumShots || all.extremeSpread === 0) return []
  const sdWithout = (index: number) => {
    const sd = velocityStatistics(velocities.filter((_, j) => j !== index))?.standardDeviation
    if (sd === undefined) throw new RangeError('the other shots of 3 or more have a deviation')
    return sd
  }
  return velocities
    .map((_, index) => ({ index, standardDeviationWithout: sdWithout(index) }))
    .toSorted((a, b) => a.standardDeviationWithout - b.standardDeviationWithout)
}
