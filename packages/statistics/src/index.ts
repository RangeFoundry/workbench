export { bisect } from './bisect.ts'
export { ipscPowerFactor, kineticEnergy, minimumImpulse } from './bullet-energy.ts'
export { chiSquareCdf, chiSquareQuantile, chiSquareSurvival } from './chi-square.ts'
export { conformalMinGroups, conformalUpperBound } from './conformal.ts'
export { type Diagnostic, InputError, need, nth } from './errors.ts'
export { fQuantileTwoNumeratorDegrees } from './f-distribution.ts'
export type { HuberLoss } from './huber.ts'
export type { Interval } from './interval.ts'
export type { StatisticsIssue } from './issue.ts'
export {
  checkLogFitLimits,
  type Identifiability,
  identifiability,
  type LogFitFailure,
  type LogFitInput,
  type LogFitResult,
  type LogFitStop,
  logLeastSquares,
} from './least-squares.ts'
export { percentile } from './percentile.ts'
export { normalsFrom, seededUniforms } from './random.ts'
export { studentTwoSidedQuantile } from './student-t.ts'
export {
  type GrubbsAdvice,
  grubbsTest,
  type ShotInfluence,
  standardDeviationInfluence,
} from './velocity-outliers.ts'
export {
  meanShotsNeeded,
  shotsNeeded,
  type VelocityStatistics,
  velocityStatistics,
} from './velocity-statistics.ts'
