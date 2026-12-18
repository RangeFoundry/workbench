/** English sentences for typed refusals (`Diagnostic`) and model refusal reasons (`InteriorReason`, `ChargeRefusal`). */
import type {
  ChargeRefusal,
  ExteriorIssue,
  InteriorIssue,
  InteriorReason,
  LoadFileIssue,
  ResistanceGap,
} from '@rangefoundry/ballistics'
import type { Diagnostic, StatisticsIssue } from '@rangefoundry/statistics'
import type { RecordNotFoundIssue, UseCaseIssue } from './issue.ts'

/** What a run lacks for a powder record's bore resistance, as the resistance warning names it. */
export const resistanceGapText: Readonly<Record<ResistanceGap, string>> = {
  cartridgeRecord: 'a cartridge record',
  bulletLength: 'a bullet length',
}

const statisticsRefusals = {
  probabilityOutsideUnit: 'probability must lie in (0, 1)',
  levelOutsideUnit: 'level must lie in (0, 1)',
  confidenceLevelOutsideUnit: 'confidence level must lie in (0, 1)',
  degreesOfFreedomNotPositive: 'degrees of freedom must be positive',
  degreesOfFreedomNotPositiveWhole: 'degrees of freedom must be a positive whole number',
  maxIterationsNotPositiveInteger: 'maxIterations must be a positive integer',
  maxConditionOutOfRange: 'maxCondition must be finite and at least 1',
  velocitiesNotFinite: 'velocities must be finite',
  relativeHalfWidthBelowMinimum: 'relative half-width must be at least 0.01',
  relativeHalfWidthOutOfReach: 'relative half-width needs more shots than the search covers',
} satisfies Record<StatisticsIssue['code'], string>

const exteriorRefusals = {
  pressureInvalid: 'pressure {pressure} Pa',
  humidityOutsideUnit: 'humidity {humidity} outside 0..1',
  temperatureInvalid: 'temperature {temperature} K',
  altitudeOutsideRange: 'altitude {altitude} m outside {low} to {high} m',
  timeOfFlightNegative: 'time of flight must be 0 or more',
  rangeNotPositive: 'range must be positive',
  targetHeadingNotNumber: 'target heading must be a number',
  targetSpeedNegative: 'target speed must be 0 or more',
  muzzleVelocityNotConverged: 'muzzle velocity did not converge',
  measuredSpeedTooLow: 'the speed measured is lower than the bullet can keep over the distance',
  distanceNotReached: 'distance {distance} m not reached ({stop})',
  velocityNotPositive: 'velocity must be positive',
  distanceNegative: 'distance must not be negative',
  outlineOutsideMethod: 'the outline gives no positive finite drag: outside the method',
  machNotPositive: 'mach must be positive',
  diameterNotPositive: 'diameter must be positive',
  noseAndBoatTailExceedLength: 'noseLength plus boatTailLength must not exceed length',
  bandDiameterBelowDiameter: 'bandDiameter must be at least the diameter',
  meplatDiameterOutsideRange: 'meplatDiameter must be zero up to the diameter',
  baseDiameterNotPositive: 'baseDiameter must be positive',
  boatTailLengthNegative: 'boatTailLength must be zero or more',
  headShapeOutsideUnit: 'headShape must be from 0 to 1',
  outlineLengthsNotPositive: 'length and noseLength must be positive',
  noCandidate: 'at least one candidate',
  dispersionNotPositive: 'dispersion must be positive',
  entryValueInvalid: 'entry value',
  entryKindUnknown: 'entry kind {kind}',
  noEntryOrChronograph: 'at least one entry or a chronograph',
  chronographMeanInvalid: 'chronograph mean',
  entryRoundingNegative: '{kind} rounding must not be negative',
  entryStandardDeviationNotPositive: '{kind} standardDeviation must be positive',
  entryShotCountInvalid: '{kind} shotCount must be a whole number of at least 1',
  entryRangeInvalid: '{kind} range',
  maxRelativeStandardUncertaintyNotPositive: 'maxRelativeStandardUncertainty must be positive',
  maxInflationNotAboveOne: 'maxInflation must exceed 1',
  residualConfidenceLevelOutsideUnit: 'residualConfidenceLevel must lie in (0, 1)',
  confidenceLevelOptionOutsideUnit: 'confidenceLevel must lie in (0, 1)',
  zeroOffsetPriorWithoutFit: 'a zeroOffset prior needs the fitZeroOffset option',
  priorNotPositive: 'prior {name} must be positive',
  priorUnknown: 'prior {name}',
  clickValueNotPositive: 'click value must be positive',
  maxZeroSigmaNotPositive: 'maxZeroSigma must be positive',
  muzzleVelocityNotPositive: 'muzzle velocity must be positive',
  stepSizeBelowMinimum: 'step size {step} s below {min} s',
  integrationBudgetExceeded: 'more than {max} integration steps in total',
  integrationStepsExceeded: 'more than {max} integration steps',
  stabilityInputsNotPositive: 'mass, diameter, length, twist and velocity must be positive',
  rangeInvalid: 'range {range}',
  zeroNotConverged: 'zero did not converge (miss {vertical} m, {horizontal} m)',
  zeroRangeNotReached: 'zero range {range} m not reached ({stop})',
  momentSlopeNotPositive: 'momentSlope must be positive (spin-stabilized bullet)',
  momentSlopeNeedsLength: 'a missing momentSlope needs the length',
  inertiaNotPositive: 'moments of inertia must be positive',
  inertiaNeedsLength: 'a missing moment of inertia needs the length',
  modifiedPointMassNeedsLiftSlope: 'the modified point mass needs liftSlope',
  modifiedPointMassNeedsTwist: 'the modified point mass needs twist and twist hand',
  modifiedPointMassNeedsAerodynamics: 'the modified point mass needs projectile.aerodynamics',
  coefficientTableMachNotRising: '{name} table Mach must rise',
  coefficientTableNodeInvalid: '{name} table node',
  coefficientTableTooShort: '{name} table needs at least two nodes',
  coefficientNotFinite: '{name} must be finite',
  modelUnknown: 'model {model}',
  zeroToleranceOrMaxYawNotPositive: 'zero tolerance and maximum yaw must be positive',
  gravityInvalid: 'gravity',
  stepBudgetInvalid: 'step budget',
  tolerancesInvalid: 'tolerances and limits',
  azimuthInvalid: 'azimuth',
  latitudeInvalid: 'latitude',
  lookAngleOutsideRange: 'look angle outside -pi/2..pi/2',
  boreAnglesInvalid: 'bore angles',
  zeroLookAngleOutsideRange: 'zero look angle outside -pi/2..pi/2',
  zeroRangeNotPositive: 'zero range must be positive',
  twistNotPositive: 'twist must be positive',
  sightInvalid: 'sight height and offset',
  lengthNotPositive: 'length must be positive',
  massNotPositive: 'mass must be positive',
  dragInterpolationUnknown: 'drag interpolation {interpolation}',
  dragCurveMachNotRising: 'drag curve Mach must rise',
  dragCurveNodeInvalid: 'drag curve node',
  dragCurveTooShort: 'a drag curve needs at least two nodes',
  bcReferenceUnknown: 'BC reference {reference}',
  bcBandsSameSpeed: 'BC bands need distinct speeds',
  bcBandInvalid: 'BC band',
  noBcBand: 'at least one BC band',
  dragModelUnknown: 'drag model {model}',
  windSegmentsNotRising: 'wind segments must end in rising order',
  windSegmentInvalid: 'wind segment',
  sessionWithoutObservation: 'at least one observation per session',
  noSession: 'at least one session',
  knotsNeedSingleBandOrCurve: 'knots need a single-band BC or a curve',
  knotsNotRising: 'knots must rise',
  knotMachNotPositive: 'knot Mach must be positive',
  knotsTooFew: 'at least two knots',
  mixedObservationsNeedUncertainty: 'observations of different kinds need standard uncertainties',
  standardUncertaintyPartial: 'standardUncertainty on all observations or none',
  standardUncertaintyNotPositive: 'standardUncertainty must be positive',
  observationRangeInvalid: 'observation range {range}',
  observationValueInvalid: 'observation value',
  observationKindUnknown: 'observation kind {kind}',
  noObservation: 'at least one observation',
  maxTotalStepsNotPositive: 'maxTotalSteps must be positive',
  airDensityOutsideRange:
    'pressure {pressure} Pa at temperature {temperature} K gives an air density of {density} kg/m3, outside 0 to {max} kg/m3',
  groupSharesShots: 'group {group}: an impact and a dial entry share their shots, keep one or name two groups',
  rangeNotReached: 'range {range} m not reached',
  rangeGroupSharesShots: 'group {range} m: an impact and a dial entry share their shots, keep one or name two groups',
} satisfies Record<ExteriorIssue['code'], string>

const interiorRefusals = {
  gasVelocityFactorNegative: 'Gas velocity factor must not be negative.',
  muzzleVelocityNegative: 'Muzzle velocity must not be negative.',
  chargeMassNegative: 'Charge mass must not be negative.',
  projectileMassNotPositive: 'Projectile mass must be positive.',
  firearmMassNotPositive: 'Firearm mass must be positive.',
  loadRatioTargetNeedsBulkDensity: 'the load ratio target needs the bulk density',
  bulkDensityNotPositive: 'bulk density must be above 0',
  targetValueNotPositive: 'target value must be above 0',
  modelLeavesBarrelBeforeWindowEnd:
    'the model at the start values leaves the barrel before the end of the trace window; start closer or raise fallFraction',
  traceWindowTooShort: 'too few trace samples in the window',
  traceNoPositivePressure: 'the trace has no positive pressure',
  sigmaPartial: 'sigma: on every trace or on none',
  chargeNotPositive: 'charge must be positive',
  noTrace: 'at least one trace',
  curveFitNeedsTwoStageVivacity: 'a curve fit needs a vivacity burn law with a two-stage form',
  fallFractionOutsideUnit: 'fallFraction must lie in (0, 1)',
  exponentStartNotPositive: 'exponent needs a start value above 0',
  transitionStartNotBelowOne: 'transition needs a start value below 1',
  formSlopeStartNotPositive: 'formSlope needs a start value above 0',
  curveFitParametersInvalid: 'parameters: burnRate, formSlope, transition and exponent, each at most once',
  sigmaNotPositive: 'sigma must be positive',
  traceSensorUnknown: 'trace.sensor: breech, mean or base',
  traceInvalid: 'trace: equal numbers of finite, strictly increasing times and finite pressures, at least 2',
  traceNeverFalls: 'the trace never falls to the fall fraction of its peak after the peak',
  rangeWithoutWidth: 'the range has no width',
  countNotPositiveInteger: 'count must be a positive integer',
  burnCoefficientOrEnergyNotPositive: 'burn coefficient and energy must be positive',
  noPoint: 'at least one point',
  inputUncertaintyNegative: '{input}: standardUncertainty must be 0 or above',
  noHeldOutString: 'at least one held-out string',
  velocitySigmaMissing: 'velocitySigma on every point',
  targetPowderNotInFit: 'the powder of the target must be one of the fit',
  velocitySigmaNegative: 'velocitySigma must be 0 or above',
  pooledFitNoCovariance: 'the pooled fit has no covariance',
  groupPriorNotPositive: 'prior {kind} of {group}: value and sigma above 0',
  priorPowderNotInSessions: 'a prior needs its powder in the sessions',
  sessionsBurnKindDiffers: 'the sessions of a powder share one burn kind',
  barrelOrTemperatureOnPoint: 'barrel length and temperature per session',
  ladderChargeOrVelocityNotPositive: 'ladder charge and velocity positive',
  propellantTemperatureNotPositive: 'propellantTemperature must be positive',
  barrelLengthNotPositive: 'barrelLength must be positive',
  sessionWithoutLadderPoint: 'at least one ladder point per session',
  rifleOrLotSigmaNotPositive: 'rifleSigma and lotSigma must be positive',
  pooledFitParametersInvalid: 'parameters: burnRate, temperatureFactor, energy, each at most once, burnRate always',
  priorParameterNotFitted: 'a prior needs its parameter in parameters',
  burnCoefficientNotFitted: 'the burn coefficient is always fitted',
  stringWithoutVelocity: 'every string needs at least one velocity',
  fitNoCovariance: 'the fit has no covariance: add rows or velocity sigmas',
  boreDiameterNotPositive: 'boreDiameter must be positive',
  startPressureTooLow: 'startPressure must be above the ignition pressure and the resistance at travel 0',
  domainMarginOutsideRange: 'domainMargin must lie in [0, 1)',
  priorsNeedVelocitySigmas: 'priors and huberThreshold need velocity sigmas',
  huberThresholdNotPositive: 'huberThreshold must be positive',
  temperatureFactorNeedsSensitivity: 'temperatureFactor needs the load to carry a temperature sensitivity other than 0',
  fitParametersInvalid: 'parameters: {parameters}, each at most once',
  pressuresNeedVelocitySigmas: 'pressures need velocity sigmas',
  velocitySigmaPartial: 'velocitySigma on all points or none',
  pressureBasisUnknown: 'pressureBasis must be one of {bases}',
  pressureWithoutBasis: 'peakPressure and pressureBasis together',
  pressureWithoutSigma: 'peakPressure and pressureSigma together',
  pressureSigmaNotPositive: 'pressureSigma must be positive',
  ladderPressureNotPositive: 'ladder pressure must be positive',
  velocitySigmaNotPositive: 'velocitySigma must be positive',
  ladderVelocityNotPositive: 'ladder velocity must be positive',
  ladderChargeNotPositive: 'ladder charge must be positive',
  noLadderPoint: 'at least one ladder point',
  heightsOrVelocitiesNotFinite: 'heights and velocities must be finite',
  shotWithoutHeightOrVelocity: 'each shot needs a height and a velocity',
  chargeTooFewShots: 'each charge needs at least two shots',
  slopeNotFinite: 'slope must be finite',
  ladderTooFewCharges: 'a ladder needs at least three charges',
  ladderLowestChargeNotPositive: 'ladder charge {charge} kg must be above 0',
  ladderAroundNeedsOddCount: 'a ladder around the charge needs an odd count',
  ladderStepCountInvalid: 'ladder steps must be an integer of at least 1',
  ladderStepNotPositive: 'ladder step must be above 0',
  ladderStartNotPositive: 'ladder start charge must be above 0',
  boreResistanceNeedsValues: 'the bore resistance of the powder needs {missing}',
  powderWithoutInteriorModel: 'the powder has no interior model',
  bulletConstructionUnknown: 'unknown bullet construction {construction}',
  barrelNotPositive: 'barrel {barrel} m must be a positive number',
  ladderTooFewStrings: 'a ladder needs at least two strings',
  chargesEqual: 'charges must differ',
  stringTooFewShots: 'each string needs at least two shots',
  standardDeviationNegative: 'standard deviation must be 0 or more',
  meanNotFinite: 'mean must be finite',
  dynamicVivacityRangeInvalid: 'dynamic vivacity: need 0 <= from < to <= 1',
  dynamicVivacityExponentNotOne: 'dynamic vivacity: exponent must be 1',
  priorValueOrSigmaNotPositive: 'prior {name}: value above 0, sigma above 0',
  priorValueBelowFloorOrSigmaNotPositive: 'prior {name}: value above the floor, sigma above 0',
  pressureBasesMixed: 'pressure rows use more than one basis: {rows}',
} satisfies Record<Exclude<InteriorIssue['code'], ExteriorIssue['code'] | StatisticsIssue['code']>, string>

const loadFileRefusals = {
  valueMissing: 'Enter a number for {field}.',
  valueNegative: '{field} must be at least 0.',
  burnFormPartial: 'Burn form: {missing} needed with the others, or leave all four empty.',
  valueNotNumber: 'Enter a number.',
  valueNotPositive: 'Must be above 0.',
  valueBelowZero: 'Must be at least 0.',
  engravingValueNeeded: 'Needed with the other engraving value, or from a powder record.',
} satisfies Record<LoadFileIssue['code'], string>

const useCaseRefusals = {
  resultNotFinite: 'result holds a non-finite number at {path}',
  powderBulkDensityOutOfRange: 'powder {powder} bulk density {density} kg/m3 must be above 0 and at most {max} kg/m3',
  powderWithoutBulkDensity: 'powder {powder} has no bulk density',
  bulletWithoutDiameter: 'bullet {bullet} has no diameter',
  bulletWithoutLength: 'bullet {bullet} has no length',
  bulletValueOutOfBounds: 'bullet {bullet} {key} {value} {unit} must be within {low} and {high} {unit}',
  bulletWithoutCoefficient: 'bullet {bullet} has no {model} ballistic coefficient',
  bulletCoefficientsWithoutBands:
    'bullet {bullet} has {count} {model} values without distinct velocity bands; send drag explicitly',
  ladderChargeNotAboveZero: 'ladder charge {charge} g must be above 0',
  recordNotFound: '{kind} {id} not found',
} satisfies Record<(UseCaseIssue | RecordNotFoundIssue)['code'], string>

/** Joins two packages' refusal templates; a code both use fails `tsc`. */
const disjoint = <L extends object, R extends object>(l: L, r: R & { [K in keyof L & keyof R]: never }) => ({
  ...l,
  ...r,
})

/** The English templates of every typed refusal code in statistics, ballistics and use-cases. */
export const refusalTemplates: Readonly<Record<string, string>> = disjoint(
  disjoint(disjoint(disjoint(statisticsRefusals, exteriorRefusals), interiorRefusals), loadFileRefusals),
  useCaseRefusals,
)

/** What an invalid interior run (`InteriorReason`) means and what to change. */
export const interiorReasonText: Readonly<Record<InteriorReason, string>> = {
  input: "A value is outside the model's range.",
  chamberVolume:
    'The charge does not fit the chamber: the solid powder and its covolume fill the usable case volume. Lower the charge or enter a larger usable case volume.',
  noShotStart: 'The powder burned out before the bullet started to move. Raise the charge or lower the start pressure.',
  stuck: 'The bullet stopped in the bore before the muzzle. Raise the charge or lower the bore resistance.',
  integration:
    'The calculation did not converge. Check the values, in particular the charge and the usable case volume.',
  maxTime:
    'The bullet did not reach the muzzle within the run time. Raise the charge or check the bullet travel and the barrel length.',
}

/** What a charge-solver refusal (`ChargeRefusal`) means. */
export const chargeRefusalText: Readonly<Record<ChargeRefusal, string>> = {
  noValidRun: 'No scanned charge gives a valid run for this load.',
  belowRange: 'The target is below the reachable range.',
  aboveRange: 'The target is above the reachable range.',
  notMonotone: 'The value crosses the target at more than one charge.',
  bracketFailed: 'No two neighboring charges with a valid run enclose the target.',
  toleranceNotReached: 'The search did not reach its tolerance.',
}

const lookup = (table: Readonly<Record<string, string>>, key: string): string | undefined =>
  Object.hasOwn(table, key) ? table[key] : undefined

/** An item of a list param: a resistance gap in its words, anything else as it is. */
const listItem = (x: unknown) => (typeof x === 'string' ? (lookup(resistanceGapText, x) ?? x) : String(x))

/** Formats a refusal parameter value for insertion into a template. */
function shownParam(name: string, v: unknown): string {
  if (Array.isArray(v)) return v.map(listItem).join(', ')
  if (name === 'rows' && typeof v === 'object' && v !== null)
    return Object.entries(v)
      .map(([basis, n]) => `${String(n)} ${basis}`)
      .join(', ')
  return String(v)
}

/** The English sentence of a typed refusal; undefined for a code without words. */
export function formatRefusal({ code, params }: Diagnostic<string, object>): string | undefined {
  const template = lookup(refusalTemplates, code)
  if (template === undefined) return undefined
  const values = new Map(Object.entries(params).map(([k, v]) => [k, shownParam(k, v)]))
  return template.replace(/\{(\w+)\}/g, (placeholder, name: string) => values.get(name) ?? placeholder)
}
