import {
  grubbsTest,
  type Interval,
  ipscPowerFactor,
  kineticEnergy,
  meanShotsNeeded,
  minimumImpulse,
  shotsNeeded,
  standardDeviationInfluence,
  velocityStatistics,
} from '@rangefoundry/statistics'

/** The part of a shot the statistics read: velocity in m/s and the reason it is excluded. */
interface StatShot {
  velocity: { value: number }
  excluded?: string | true | undefined
}

/** Statistics of one string of a session. */
export interface StringStats {
  /** Shots in the statistics: all but the excluded ones. */
  count: number
  excluded: number
  /** m/s. */
  mean: number
  /** Student t interval of the population mean at `confidenceLevel`, m/s; undefined below two shots. */
  meanInterval: Interval | undefined
  /** Sample standard deviation (n - 1), m/s; undefined below two shots. */
  standardDeviation: number | undefined
  /** Extreme spread, max - min, m/s. */
  extremeSpread: number
  min: number
  max: number
  /** Chi-square interval of the population SD at `confidenceLevel`, m/s; undefined below three shots. */
  standardDeviationInterval: Interval | undefined
  confidenceLevel: number
}

/** Advice on the shot farthest from the mean and its influence on SD; nothing is excluded. */
export interface SeriesOutlierAdvice {
  /** 0-based index in the original shots array. */
  shotIndex: number
  /** 1-based shot number. */
  shotNumber: number
  /** Grubbs statistic G and critical value at 5 %; outlier is true when G exceeds critical. */
  statistic: number
  critical: number
  outlier: boolean
  /** Sample SD of the remaining active shots without this shot, m/s. */
  standardDeviationWithout: number
}

/** Kinetic energy, IPSC power factor and minimum impulse for a bullet mass and velocity. */
export interface BulletEnergyMetrics {
  /** Kinetic energy, J. */
  energyJ: number
  /** IPSC power factor, kgr·ft/s. */
  powerFactor: number
  /** Minimum impulse (MIP), 10 g·m/s. */
  minimumImpulse: number
}

/** Statistics of one string over its shots without an exclusion reason; undefined when none is left. */
export function stringStats(shots: readonly StatShot[]): StringStats | undefined {
  const v = shots.filter((s) => !s.excluded).map((s) => s.velocity.value)
  const st = velocityStatistics(v)
  if (!st) return undefined
  return {
    count: st.count,
    excluded: shots.length - v.length,
    mean: st.mean,
    meanInterval: st.meanInterval,
    standardDeviation: st.standardDeviation,
    extremeSpread: st.extremeSpread,
    min: st.min,
    max: st.max,
    standardDeviationInterval: st.standardDeviationInterval,
    confidenceLevel: st.confidenceLevel,
  }
}

/** Grubbs outlier check and leave-one-out SD influence over active shots; undefined below three shots or constant velocity. */
export function seriesOutlierAdvice(shots: readonly StatShot[]): SeriesOutlierAdvice | undefined {
  const active: { index: number; velocity: number }[] = []
  shots.forEach((s, index) => {
    if (!s.excluded) active.push({ index, velocity: s.velocity.value })
  })
  const velocities = active.map((a) => a.velocity)
  const grubbs = grubbsTest(velocities)
  if (!grubbs) return undefined
  const influence = standardDeviationInfluence(velocities).find((entry) => entry.index === grubbs.index)
  const target = active[grubbs.index]
  if (!influence || !target) return undefined
  return {
    shotIndex: target.index,
    shotNumber: target.index + 1,
    statistic: grubbs.statistic,
    critical: grubbs.critical,
    outlier: grubbs.outlier,
    standardDeviationWithout: influence.standardDeviationWithout,
  }
}

/** Kinetic energy (J), IPSC power factor and MIP from bullet mass (kg) and velocity (m/s). */
export function bulletMetrics(
  massKg: number | undefined,
  velocityMs: number | undefined,
): BulletEnergyMetrics | undefined {
  if (
    massKg === undefined ||
    velocityMs === undefined ||
    !Number.isFinite(massKg) ||
    !Number.isFinite(velocityMs) ||
    massKg <= 0 ||
    velocityMs <= 0
  )
    return undefined
  return {
    energyJ: kineticEnergy(massKg, velocityMs),
    powerFactor: ipscPowerFactor(massKg, velocityMs),
    minimumImpulse: minimumImpulse(massKg, velocityMs),
  }
}

/** Shots required at `level` for ±30 % SD half-width and ±0.5 SD mean half-width. */
export function shotsNeededTargets(level = 0.95): { sd: number; mean: number } {
  return {
    sd: shotsNeeded(0.3, level),
    mean: meanShotsNeeded(0.5, level),
  }
}
