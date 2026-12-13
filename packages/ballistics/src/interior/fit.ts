/** Fits the burn coefficient and on request the start pressure, a chamber volume factor, the specific energy and a temperature-sensitivity factor of M3 to one ladder or several (barrel lengths, temperatures) by weighted least squares, with optional Gaussian priors and Huber loss, and predicts the band at any charge (`apps/docs/docs/models/interior-powder-fit.md`); one `interior` run per distinct charge, barrel length and temperature; SI in and out. */

import {
  checkLogFitLimits,
  chiSquareQuantile,
  InputError,
  type LogFitResult,
  type LogFitStop,
  logLeastSquares,
  nth,
  studentTwoSidedQuantile,
} from '@rangefoundry/statistics'
import { type BallisticsIssue, need } from '../issue.ts'
import type { Complete } from '../key-list.ts'
import { positive, type Settings } from '../settings.ts'
import {
  type InteriorInvalid,
  type InteriorLoad,
  type InteriorOptions,
  type InteriorResult,
  interior,
} from './model.ts'

/** The `pressureMethod` vocabulary of the cartridge records; values on different bases are not converted into each other. */
export type PressureBasis = 'transducer' | 'piezo' | 'case-contact' | 'crusher' | 'energy'

const pressureBases: readonly string[] = ['transducer', 'piezo', 'case-contact', 'crusher', 'energy']

/** One charge of a chronograph ladder: measured muzzle velocity and, optionally, peak pressure. */
export interface LadderPoint {
  /** Charge mass, kg. */
  charge: number
  /** Mean muzzle velocity of the string, m/s. */
  muzzleVelocity: number
  /** Standard uncertainty of `muzzleVelocity`, m/s; on all points or none. */
  velocitySigma?: number
  /** Measured peak pressure, Pa; compared with the predicted peak breech pressure. */
  peakPressure?: number
  /** Standard uncertainty of `peakPressure`, Pa; required with `peakPressure`. */
  pressureSigma?: number
  /** Basis `peakPressure` was measured on; required with `peakPressure`, and all pressures of a fit share one. */
  pressureBasis?: PressureBasis
  /** Projectile travel to the muzzle of the barrel fired, m; default the load's. */
  barrelLength?: number
  /** Propellant temperature of the string, K; default the load's. */
  propellantTemperature?: number
}

const parameterList = [
  'burnRate',
  'startPressure',
  'volumeFactor',
  'energy',
  'temperatureFactor',
] as const satisfies readonly PowderParameter[]
const parameterNames: readonly PowderParameter[] = parameterList satisfies Complete<
  PowderParameter,
  typeof parameterList
>

/** The burn coefficient (or vivacity, by the burn kind), the start pressure, Pa, a chamber volume factor (1 leaves it as given), the specific energy, J/kg, and a factor on both temperature sensitivities (1 leaves them; the load must carry them); energy and temperature factor need ladders at several barrel lengths or temperatures (`apps/docs/docs/models/interior-powder-fit.md`, "Several barrel lengths and temperatures"). */
export type PowderParameter = 'burnRate' | 'startPressure' | 'volumeFactor' | 'energy' | 'temperatureFactor'

/** Gaussian prior of one fitted parameter in its log parameter (`apps/docs/docs/models/interior-powder-fit.md`, "Prior and robust loss"). */
export interface PowderPrior {
  /** In the unit of the parameter: burn coefficient and volume factor above 0 (a volume factor prior centered on 1 where the volume is a record's nominal one), start pressure above the floor of the shot start, as the fitted value is. */
  value: number
  /** Standard deviation of the log parameter: of ln(value) for the burn coefficient and the volume factor, of ln(value - floor) for the start pressure. */
  sigma: number
}

/** Options of `fitPowder`. */
export interface PowderFitOptions {
  /** Default ['burnRate']; `startPressure` needs measured pressures, and `volumeFactor` on a ladder too narrow to separate it from the burn rate needs a prior on it or measured pressures (`apps/docs/docs/models/interior-powder-fit.md`, "Identifiability"). */
  parameters?: readonly PowderParameter[] | undefined
  /** Levenberg-Marquardt iterations (accepted plus rejected steps) before the fit fails with reason `not-converged`; default 30. */
  maxIterations?: number | undefined
  /** Largest condition number of the column-scaled Jacobian; default 1e3. */
  maxCondition?: number | undefined
  /** None by default; with priors the fit returns the maximum of the posterior; needs `velocitySigma` on the ladder. */
  priors?: Partial<Record<PowderParameter, PowderPrior | undefined>>
  /** In sigmas of the ladder rows; none by default (quadratic loss); needs `velocitySigma` on the ladder. */
  huberThreshold?: number | undefined
  /** Integration settings of every `interior` run; default `interiorDefaults`. */
  options?: Settings<InteriorOptions> | undefined
  /** Relative margin that widens each axis of the fit's `domain`, in [0, 1); default `powderDomainMargin`. */
  domainMargin?: number | undefined
}

/** Default relative margin of a fit's `domain`: the range edge, outside which the interval loses coverage once the model has any error. */
const powderDomainMargin = 0

/** Relative tolerance above the barrel length and bore diameter of the data, for values rounded in the input. */
const powderDomainTolerance = 0.025

/** Relative tolerance of the domain check, so that a value converted from a typed unit is inside at an edge it equals. */
const powderDomainEdgeTolerance = 1e-12

/** An axis on which a prediction can leave the data a powder was fitted to. */
export type PowderAxis = 'charge' | 'velocity' | 'pressure' | 'boreDiameter' | 'barrelLength'

/** A closed range of one axis, in the axis's SI unit. */
export interface PowderAxisRange {
  /** Smallest value inside. */
  min: number
  /** Largest value inside. */
  max: number
}

/** The span of the fitted data on each axis widened by `margin`, the upper end of bore diameter and barrel length by at least 2.5 % (a value at the widened end is inside); `pressure` absent without measured pressures. */
export interface PowderDomain {
  /** Relative margin that widened each range. */
  margin: number
  /** Charge mass, kg. */
  charge: PowderAxisRange
  /** Measured muzzle velocity, m/s. */
  velocity: PowderAxisRange
  /** Measured peak pressure, Pa. */
  pressure?: PowderAxisRange
  /** Bore diameter of the load, m. */
  boreDiameter: PowderAxisRange
  /** Barrel length of the ladder points, m. */
  barrelLength: PowderAxisRange
}

/** The axes on which a prediction lies outside the `domain`, each with the side it lies on. */
export type PowderExtrapolation = Partial<Record<PowderAxis, 'below' | 'above'>>

const axisList = [
  'charge',
  'velocity',
  'pressure',
  'boreDiameter',
  'barrelLength',
] as const satisfies readonly PowderAxis[]
const axes: readonly string[] = axisList satisfies Complete<PowderAxis, typeof axisList>
const isAxis = (key: string): key is PowderAxis => axes.includes(key)

/** The axes of `values` that lie outside `domain`; an axis without a range or a value is not checked. */
export function outsideDomain(domain: PowderDomain, values: Partial<Record<PowderAxis, number>>): PowderExtrapolation {
  const outside: PowderExtrapolation = {}
  for (const [axis, value] of Object.entries(values)) {
    if (!isAxis(axis) || value === undefined) continue
    const range = domain[axis]
    if (range === undefined) continue
    if (value < range.min * (1 - powderDomainEdgeTolerance)) outside[axis] = 'below'
    else if (value > range.max * (1 + powderDomainEdgeTolerance)) outside[axis] = 'above'
  }
  return outside
}

/** A fitted parameter: start value, result and uncertainty. A volume factor starts at 1. */
export interface FittedPowderParameter {
  /** Which parameter. */
  name: PowderParameter
  /** Value in the input load. */
  initial: number
  /** Fitted value, same unit as `initial`. */
  value: number
  /** Standard uncertainty; absent when it cannot be estimated (n = p without sigmas). */
  standardUncertainty?: number
}

/** Observed and predicted value of one ladder row after the fit. */
export interface PowderFitResidual {
  /** Muzzle velocity (m/s) or peak pressure (Pa); the unit of the values below. */
  kind: 'velocity' | 'pressure'
  /** Charge mass of the ladder point, kg. */
  charge: number
  /** Measured value. */
  observed: number
  /** Value of `interior` at the fitted parameters. */
  predicted: number
  /** Predicted minus observed. */
  residual: number
}

/** Result of `fitPowder`. */
export interface PowderFit {
  /** The input load with the fitted values applied (a volume factor scales its chamber volume); its charge is the input's. */
  load: InteriorLoad
  /** Fitted parameters, in the order of `PowderFitOptions.parameters`. */
  parameters: FittedPowderParameter[]
  /** Absent like `standardUncertainty`. */
  correlation?: number[][]
  /** Of the log parameters in `PowderParameter` order (theta, relative to each parameter's initial value); absent like `standardUncertainty`; `predictPowder` propagates it. */
  covariance?: number[][]
  /** Whether the ladder carried velocity uncertainties; without them the covariance is scaled by the residual. */
  weighted: boolean
  /** `refined` when a prior on the burn coefficient was given, else `from-scratch`. */
  basis: PowderFitBasis
  /** Number of pressure rows per basis; at most one entry, none without pressures. */
  pressureRows: Partial<Record<PressureBasis, number>>
  /** One row per velocity, then pressure, of each ladder point in input order. */
  residuals: PowderFitResidual[]
  /** Sum of squared residuals over sigma (sigma 1 where the ladder has none), plus `priorChiSquare`. */
  chiSquare: number
  /** The ladder rows' share of `chiSquare`, whatever the loss. */
  dataChiSquare: number
  /** The priors' share of `chiSquare`: the squared distance of each log parameter from its prior center in prior sigmas; 0 without priors. */
  priorChiSquare: number
  /** The minimized cost: `chiSquare`, or with `huberThreshold` the Huber loss of the rows plus `priorChiSquare`. */
  loss: number
  /** Degrees of freedom: rows minus parameters. */
  degreesOfFreedom: number
  /** Condition number of the column-scaled Jacobian at the solution. */
  conditionNumber: number
  /** Smallest and largest ladder charge, kg. */
  chargeRange: { min: number; max: number }
  /** The data the fit holds for, with a margin: `predictPowder` names the axes outside it. */
  domain: PowderDomain
  /** Iterations of the solver. */
  iterations: number
  /** The rule that ended the solver: a cost drop below the tolerance, or a step below 1e-8. */
  stop: LogFitStop
  /** Whether the ladder rows beyond the Huber threshold were the same before and after the last accepted step; true without `huberThreshold`. */
  weightsSettled: boolean
  /** `interior` runs of the fit. */
  runCount: number
}

/** What a fit started from: a prior on the burn coefficient (`refined`) or the ladder alone. */
export type PowderFitBasis = 'refined' | 'from-scratch'

/** Why a fit failed, the `reason` of a `PowderFitError`; `invalid` is an invalid `interior` run. */
export type PowderFitReason = 'underdetermined' | 'unresolved' | 'ill-conditioned' | 'invalid' | 'not-converged'

/** `reason` is `underdetermined` (fewer ladder rows than parameters), `unresolved` or `ill-conditioned` (the ladder does not separate the parameters), `invalid` (an `interior` run at a ladder charge is not valid) or `not-converged` (`maxIterations`). */
export class PowderFitError extends InputError {
  readonly reason: PowderFitReason
  readonly conditionNumber?: number | undefined
  /** Indices of parameters the ladder does not resolve. */
  readonly unresolved?: number[] | undefined
  /** Parameter combination (in log parameters, column-scaled) with the smallest eigenvalue. */
  readonly direction?: number[] | undefined
  readonly estimate?: FittedPowderParameter[] | undefined
  /** With `invalid`: the ladder charge, kg, whose `interior` run was invalid. */
  readonly charge?: number | undefined
  /** With `invalid`: that run's result. */
  readonly result?: InteriorInvalid | undefined

  constructor(
    reason: PowderFitReason,
    extra: {
      conditionNumber?: number | undefined
      unresolved?: number[] | undefined
      direction?: number[] | undefined
      estimate?: FittedPowderParameter[] | undefined
      charge?: number | undefined
      result?: InteriorInvalid | undefined
    } = {},
  ) {
    super(`powder fit: ${reason}`)
    this.name = 'PowderFitError'
    this.reason = reason
    this.conditionNumber = extra.conditionNumber
    this.unresolved = extra.unresolved
    this.direction = extra.direction
    this.estimate = extra.estimate
    this.charge = extra.charge
    this.result = extra.result
  }
}

/** Failure of `fitPowder` when the pressure rows of a ladder use more than one basis. */
export class MixedPressureBasisError extends InputError {
  /** Number of pressure rows per basis. */
  readonly rows: Partial<Record<PressureBasis, number>>

  constructor(rows: Partial<Record<PressureBasis, number>>) {
    super({ code: 'pressureBasesMixed', params: { rows } } satisfies BallisticsIssue)
    this.name = 'MixedPressureBasisError'
    this.rows = rows
  }
}

/** Smallest ratio of the longest to the shortest barrel length at which `energy` is fitted. */
const minLengthSpan = 1.05

/** Start pressure below which the shot start does not depend on it: max(p_i, p_f + p_e(0)). */
function startPressureFloor(load: InteriorLoad): number {
  const first = load.resistance?.engraving?.[0]
  const engraving = first?.travel === 0 ? first.pressure : 0
  return Math.max(load.ignitionPressure, (load.resistance?.friction ?? 0) + engraving)
}

type Valid = Extract<InteriorResult, { valid: true }>

/** Checks the ladder points; returns how many carry `velocitySigma` (all or none). */
function checkLadder(ladder: readonly LadderPoint[]): number {
  need(ladder.length > 0, { code: 'noLadderPoint', params: {} })
  for (const x of ladder) {
    need(x.charge !== undefined && positive(x.charge), {
      code: 'ladderChargeNotPositive',
      params: {},
    })
    need(x.muzzleVelocity !== undefined && positive(x.muzzleVelocity), {
      code: 'ladderVelocityNotPositive',
      params: {},
    })
    need(positive(x.velocitySigma), { code: 'velocitySigmaNotPositive', params: {} })
    need(positive(x.peakPressure), { code: 'ladderPressureNotPositive', params: {} })
    need(positive(x.pressureSigma), { code: 'pressureSigmaNotPositive', params: {} })
    need(positive(x.barrelLength), { code: 'barrelLengthNotPositive', params: {} })
    need(positive(x.propellantTemperature), {
      code: 'propellantTemperatureNotPositive',
      params: {},
    })
    need((x.peakPressure === undefined) === (x.pressureSigma === undefined), {
      code: 'pressureWithoutSigma',
      params: {},
    })
    need((x.peakPressure === undefined) === (x.pressureBasis === undefined), {
      code: 'pressureWithoutBasis',
      params: {},
    })
    need(x.pressureBasis === undefined || pressureBases.includes(x.pressureBasis), {
      code: 'pressureBasisUnknown',
      params: { bases: [...pressureBases] },
    })
  }
  const withSigma = ladder.filter((x) => x.velocitySigma !== undefined).length
  need(withSigma === 0 || withSigma === ladder.length, { code: 'velocitySigmaPartial', params: {} })
  need(withSigma > 0 || ladder.every((x) => x.peakPressure === undefined), {
    code: 'pressuresNeedVelocitySigmas',
    params: {},
  })
  return withSigma
}

/** Pressure rows per basis of a checked ladder; throws `MixedPressureBasisError` for more than one basis. */
function pressureRowsPerBasis(ladder: readonly LadderPoint[]): Partial<Record<PressureBasis, number>> {
  const counts = new Map<PressureBasis, number>()
  for (const { pressureBasis } of ladder) {
    if (pressureBasis !== undefined) counts.set(pressureBasis, (counts.get(pressureBasis) ?? 0) + 1)
  }
  const rows: Partial<Record<PressureBasis, number>> = Object.fromEntries(counts)
  if (counts.size > 1) throw new MixedPressureBasisError(rows)
  return rows
}

/** One observation of the fit: a ladder velocity or pressure with its sigma (1 without one). */
interface LadderRow {
  kind: 'velocity' | 'pressure'
  charge: number
  barrelLength: number | undefined
  temperature: number | undefined
  value: number
  sigma: number
}

/** The velocity, then the pressure, of each ladder point in input order. */
function ladderRows(ladder: readonly LadderPoint[]): LadderRow[] {
  return ladder.flatMap((x) => [
    {
      kind: 'velocity' as const,
      charge: x.charge,
      barrelLength: x.barrelLength,
      temperature: x.propellantTemperature,
      value: x.muzzleVelocity,
      sigma: x.velocitySigma ?? 1,
    },
    ...(x.peakPressure === undefined
      ? []
      : [
          {
            kind: 'pressure' as const,
            charge: x.charge,
            barrelLength: x.barrelLength,
            temperature: x.propellantTemperature,
            value: x.peakPressure,
            sigma: x.pressureSigma ?? 1,
          },
        ]),
  ])
}

/** The start value of parameter `p` of `load`. */
function startValue(load: InteriorLoad, p: PowderParameter): number {
  const burn = load.propellant.burn
  if (p === 'startPressure') return load.startPressure
  if (p === 'volumeFactor' || p === 'temperatureFactor') return 1
  if (p === 'energy') return load.propellant.specificEnergy
  return burn.kind === 'vivacity' ? burn.vivacity : burn.coefficient
}

const withPropellant = (l: InteriorLoad, p: Partial<InteriorLoad['propellant']>): InteriorLoad => ({
  ...l,
  propellant: { ...l.propellant, ...p },
})

/** `l` with parameter `name` at `v`; the factors scale the values of the fitted `load`. */
function withParameter(load: InteriorLoad, l: InteriorLoad, name: PowderParameter, v: number): InteriorLoad {
  const burn = load.propellant.burn
  if (name === 'burnRate')
    return withPropellant(l, {
      burn: burn.kind === 'vivacity' ? { ...burn, vivacity: v } : { ...burn, coefficient: v },
    })
  if (name === 'startPressure') return { ...l, startPressure: v }
  if (name === 'volumeFactor') return { ...l, chamber: { ...l.chamber, volume: load.chamber.volume * v } }
  if (name === 'energy') return withPropellant(l, { specificEnergy: v })
  const t = load.propellant.temperatureSensitivity
  return t === undefined ? l : withPropellant(l, { temperatureSensitivity: { ...t, cold: t.cold * v, hot: t.hot * v } })
}

/** Start values, the load at given values, and the values at log parameters theta. */
function powderParameterMap(load: InteriorLoad, parameters: readonly PowderParameter[], floor: number) {
  const initial = parameters.map((p) => startValue(load, p))
  if (!parameters.every((p) => parameterNames.includes(p)))
    throw new InputError({
      code: 'fitParametersInvalid',
      params: { parameters: [...parameterNames] },
    } satisfies BallisticsIssue)
  const apply = (values: number[]): InteriorLoad =>
    parameters.reduce((l, name, k) => withParameter(load, l, name, nth(values, k)), load)
  // log parameters; the start pressure in ln((p_st - p_floor)/(p_st0 - p_floor)), so no step reaches the floor
  const offset = parameters.map((p) => (p === 'startPressure' ? floor : 0))
  const q = (theta: number[]) =>
    initial.map((v, j) => {
      const base = nth(offset, j)
      return base + (v - base) * Math.exp(nth(theta, j))
    })
  const estimate = (theta: number[]): FittedPowderParameter[] => {
    const values = q(theta)
    return parameters.map((name, j) => ({ name, initial: nth(initial, j), value: nth(values, j) }))
  }
  return { initial, apply, offset, q, estimate }
}

/** The map of the fitted parameters onto the load, from `powderParameterMap`. */
type PowderParameterMap = ReturnType<typeof powderParameterMap>

/** Checks the requested parameters against the load and the ladder; `energy` needs cut-down barrels. */
function checkParameters(load: InteriorLoad, ladder: readonly LadderPoint[], parameters: readonly PowderParameter[]) {
  need(
    parameters.length > 0 &&
      new Set(parameters).size === parameters.length &&
      parameters.every((p) => parameterNames.includes(p)),
    { code: 'fitParametersInvalid', params: { parameters: [...parameterNames] } },
  )
  const sensitivity = load.propellant.temperatureSensitivity
  need(
    !parameters.includes('temperatureFactor') ||
      (sensitivity !== undefined && (sensitivity.cold !== 0 || sensitivity.hot !== 0)),
    { code: 'temperatureFactorNeedsSensitivity', params: {} },
  )
  // a charge ladder at one length leaves the energy to the model error of every fixed input, so cut-down barrels are required
  const lengths = ladder.map((x) => x.barrelLength ?? load.barrel.length)
  if (parameters.includes('energy') && Math.max(...lengths) < minLengthSpan * Math.min(...lengths))
    throw new PowderFitError('unresolved', { unresolved: [parameters.indexOf('energy')] })
}

export function checkSolverOptions(
  maxIterations: number,
  maxCondition: number,
  huberThreshold: number | undefined,
): void {
  checkLogFitLimits(maxIterations, maxCondition)
  need(huberThreshold === undefined || (Number.isFinite(huberThreshold) && huberThreshold > 0), {
    code: 'huberThresholdNotPositive',
    params: {},
  })
}

/** The checked inputs of a powder fit, with the defaults of its options. */
interface PowderFitSetup {
  parameters: readonly PowderParameter[]
  maxIterations: number
  maxCondition: number
  domainMargin: number
  /** How many ladder points carry `velocitySigma` (all or none). */
  withSigma: number
  pressureRows: Partial<Record<PressureBasis, number>>
  /** The given priors, in the order of `options.priors`. */
  priors: { name: string; prior: PowderPrior }[]
  /** Pa, the floor of the start pressure. */
  floor: number
}

/** In the order of `options.priors`; each needs its parameter among the fitted ones, and priors and a Huber loss need velocity sigmas. */
function givenPriors(
  options: PowderFitOptions,
  parameters: readonly PowderParameter[],
  withSigma: number,
): PowderFitSetup['priors'] {
  const priors: PowderFitSetup['priors'] = Object.entries(options.priors ?? {}).flatMap(([name, prior]) =>
    prior === undefined ? [] : [{ name, prior }],
  )
  need(
    priors.every(({ name }) => (parameters as readonly string[]).includes(name)),
    { code: 'priorParameterNotFitted', params: {} },
  )
  need(withSigma > 0 || (priors.length === 0 && options.huberThreshold === undefined), {
    code: 'priorsNeedVelocitySigmas',
    params: {},
  })
  return priors
}

/** Checks the options, the ladder and the priors of a powder fit. */
function checkPowderFit(load: InteriorLoad, ladder: readonly LadderPoint[], options: PowderFitOptions): PowderFitSetup {
  const {
    parameters = ['burnRate'],
    maxIterations = 30,
    maxCondition = 1e3,
    domainMargin = powderDomainMargin,
  } = options
  need(Number.isFinite(domainMargin) && domainMargin >= 0 && domainMargin < 1, {
    code: 'domainMarginOutsideRange',
    params: {},
  })
  const withSigma = checkLadder(ladder)
  const pressureRows = pressureRowsPerBasis(ladder)
  checkParameters(load, ladder, parameters)
  checkSolverOptions(maxIterations, maxCondition, options.huberThreshold)
  const priors = givenPriors(options, parameters, withSigma)
  const floor = startPressureFloor(load)
  need(!parameters.includes('startPressure') || load.startPressure > floor, {
    code: 'startPressureTooLow',
    params: {},
  })
  return {
    parameters,
    maxIterations,
    maxCondition,
    domainMargin,
    withSigma,
    pressureRows,
    priors,
    floor,
  }
}

/** A prior as a pseudo-row after the data: observed log center, predicted theta `k`, its sigma. */
interface PriorRow {
  k: number
  sigma: number
  centre: number
}

/** The priors of `setup` as pseudo-rows of the log parameters of `map`. */
function priorRows(setup: PowderFitSetup, map: PowderParameterMap): PriorRow[] {
  return setup.priors.map(({ name, prior }) => {
    const k = (setup.parameters as readonly string[]).indexOf(name)
    const base = nth(map.offset, k)
    need(
      Number.isFinite(prior.value) && prior.value > base && Number.isFinite(prior.sigma) && prior.sigma > 0,
      base === 0
        ? { code: 'priorValueOrSigmaNotPositive', params: { name } }
        : { code: 'priorValueBelowFloorOrSigmaNotPositive', params: { name } },
    )
    return {
      k,
      sigma: prior.sigma,
      centre: Math.log((prior.value - base) / (nth(map.initial, k) - base)),
    }
  })
}

/** The run a ladder row needs: one per distinct charge, barrel length and temperature. */
const conditionKey = (o: LadderRow) => `${o.charge} ${o.barrelLength} ${o.temperature}`

/** What a powder fit runs on: the parameter map, the ladder's rows and runs, and the counters of the runs. */
interface LadderProblem {
  map: PowderParameterMap
  rows: LadderRow[]
  /** The distinct conditions of the rows, one run each. */
  conditions: LadderRow[]
  /** Index into `conditions` per row. */
  index: number[]
  options: Settings<InteriorOptions> | undefined
  /** Model runs so far. */
  runCount: number
  /** The last invalid run. */
  rejected: { charge?: number; result?: InteriorInvalid }
}

function ladderProblem(
  map: PowderParameterMap,
  rows: LadderRow[],
  options: Settings<InteriorOptions> | undefined,
): LadderProblem {
  const runs = new Map(rows.map((o) => [conditionKey(o), o]))
  const keys = [...runs.keys()]
  return {
    map,
    rows,
    conditions: [...runs.values()],
    index: rows.map((o) => keys.indexOf(conditionKey(o))),
    options,
    runCount: 0,
    rejected: {},
  }
}

/** Predicted values per observation at the parameter `values`, or null when a run is invalid. */
function evaluateLadder(problem: LadderProblem, values: number[]): number[] | null {
  const trial = problem.map.apply(values)
  const results: Valid[] = []
  for (const { charge, barrelLength, temperature } of problem.conditions) {
    problem.runCount++
    const r = interior(
      {
        ...trial,
        charge,
        ...(barrelLength === undefined ? {} : { barrel: { ...trial.barrel, length: barrelLength } }),
        ...(temperature === undefined ? {} : { propellantTemperature: temperature }),
      },
      problem.options,
    )
    if (!r.valid) {
      problem.rejected = { charge, result: r }
      return null
    }
    results.push(r)
  }
  return problem.rows.map((o, i) =>
    o.kind === 'velocity'
      ? nth(results, nth(problem.index, i)).muzzleVelocity
      : nth(results, nth(problem.index, i)).peakBreechPressure,
  )
}

/** The least-squares fit of the ladder rows and the prior pseudo-rows. */
function solvePowder(
  problem: LadderProblem,
  setup: PowderFitSetup,
  priors: readonly PriorRow[],
  huberThreshold: number | undefined,
): LogFitResult {
  const { map, rows } = problem
  // q(0), not `initial`: with the start pressure fitted they can differ in the last place
  const first = evaluateLadder(problem, map.q(setup.parameters.map(() => 0)))
  if (!first) throw new PowderFitError('invalid', problem.rejected)
  return logLeastSquares({
    parameterCount: setup.parameters.length,
    observed: [...rows.map((o) => o.value), ...priors.map((x) => x.centre)],
    standardUncertainty: [...rows.map((o) => o.sigma), ...priors.map((x) => x.sigma)],
    weighted: setup.withSigma > 0,
    // a Jacobian entry below 1e-6 of the observation per unit log parameter is noise; a prior row never is
    floor: [...rows.map((o) => (1e-6 * o.value) / o.sigma), ...priors.map(() => 0)],
    first: [...first, ...priors.map(() => 0)],
    predict: (trial) => {
      const out = evaluateLadder(problem, map.q(trial))
      return out && [...out, ...priors.map((x) => nth(trial, x.k))]
    },
    ...(huberThreshold === undefined ? {} : { huber: { threshold: huberThreshold, count: rows.length } }),
    maxIterations: setup.maxIterations,
    maxCondition: setup.maxCondition,
    fail: (reason, theta, extra = {}) => {
      const e = { ...extra, estimate: map.estimate(theta) }
      throw reason === 'unreachable'
        ? new PowderFitError('invalid', { ...e, ...problem.rejected })
        : new PowderFitError(reason, e)
    },
  })
}

/** Each fitted parameter at the solution, with its standard uncertainty where the fit has one. */
function fittedParameters(
  parameters: readonly PowderParameter[],
  map: PowderParameterMap,
  fit: LogFitResult,
): FittedPowderParameter[] {
  const values = map.q(fit.theta)
  return parameters.map((name, k) => {
    const value = nth(values, k)
    return {
      name,
      initial: nth(map.initial, k),
      value,
      ...(fit.standardUncertainty
        ? { standardUncertainty: (value - nth(map.offset, k)) * nth(fit.standardUncertainty, k) }
        : {}),
    }
  })
}

/** Observed and predicted value of each ladder row. */
const ladderResiduals = (rows: readonly LadderRow[], predicted: readonly number[]) =>
  rows.map((o, i) => {
    const value = nth(predicted, i)
    return {
      kind: o.kind,
      charge: o.charge,
      observed: o.value,
      predicted: value,
      residual: value - o.value,
    }
  })

/** Points with another `barrelLength` or `propellantTemperature` are fired from another barrel or at another temperature. */
export function fitPowder(
  load: InteriorLoad,
  ladder: readonly LadderPoint[],
  options: PowderFitOptions = {},
): PowderFit {
  const setup = checkPowderFit(load, ladder, options)
  const { parameters } = setup
  const rows = ladderRows(ladder)
  if (rows.length < parameters.length) throw new PowderFitError('underdetermined')
  const map = powderParameterMap(load, parameters, setup.floor)
  const priors = priorRows(setup, map)
  const problem = ladderProblem(map, rows, options.options)
  const charges = [...new Set(ladder.map((x) => x.charge))]
  const fit = solvePowder(problem, setup, priors, options.huberThreshold)
  return {
    load: map.apply(map.q(fit.theta)),
    parameters: fittedParameters(parameters, map, fit),
    ...(fit.correlation ? { correlation: fit.correlation } : {}),
    ...(fit.covariance ? { covariance: fit.covariance } : {}),
    weighted: setup.withSigma > 0,
    basis: options.priors?.burnRate === undefined ? 'from-scratch' : 'refined',
    pressureRows: setup.pressureRows,
    residuals: ladderResiduals(rows, fit.predicted),
    chiSquare: fit.chiSquare,
    dataChiSquare: rows.reduce((sum, o, i) => sum + ((nth(fit.predicted, i) - o.value) / o.sigma) ** 2, 0),
    priorChiSquare: priors.reduce((sum, x) => sum + ((nth(fit.theta, x.k) - x.centre) / x.sigma) ** 2, 0),
    loss: fit.loss,
    degreesOfFreedom: rows.length - parameters.length,
    conditionNumber: fit.conditionNumber,
    chargeRange: { min: Math.min(...charges), max: Math.max(...charges) },
    domain: fitDomain(load, ladder, setup.domainMargin),
    iterations: fit.iterations,
    stop: fit.stop,
    weightsSettled: fit.weightsSettled,
    runCount: problem.runCount,
  }
}

/** The ranges of the ladder's charges, velocities, pressures and barrel lengths and of the load's bore, widened by `margin` (bore and barrel above by at least the tolerance). */
function fitDomain(load: InteriorLoad, ladder: readonly LadderPoint[], margin: number): PowderDomain {
  const widen = (values: readonly number[], above = margin): PowderAxisRange => ({
    min: Math.min(...values) * (1 - margin),
    max: Math.max(...values) * (1 + above),
  })
  const tolerance = Math.max(margin, powderDomainTolerance)
  const pressures = ladder.flatMap((x) => (x.peakPressure === undefined ? [] : [x.peakPressure]))
  return {
    margin,
    charge: widen(ladder.map((x) => x.charge)),
    velocity: widen(ladder.map((x) => x.muzzleVelocity)),
    ...(pressures.length > 0 ? { pressure: widen(pressures) } : {}),
    boreDiameter: widen([load.chamber.boreDiameter], tolerance),
    barrelLength: widen(
      ladder.map((x) => x.barrelLength ?? load.barrel.length),
      tolerance,
    ),
  }
}

/** Options of `predictPowder`. */
export interface PowderPredictionOptions {
  /** Coverage of the interval, in (0, 1); default 0.9. */
  level?: number | undefined
  /** Barrel length of the prediction, m; default the load's. */
  barrelLength?: number | undefined
  /** Bore diameter of the prediction, m (the bore area and a given chamber area scale with its square); default the load's. */
  boreDiameter?: number | undefined
  /** Propellant temperature of the prediction, K; default the load's. */
  propellantTemperature?: number | undefined
  /** Integration settings of the `interior` runs; use the fit's own, default `interiorDefaults`. */
  options?: Settings<InteriorOptions> | undefined
}

/** A predicted value with its parameter uncertainty and interval. */
export interface PowderPredictionBand {
  /** Value of `interior` at the fitted parameters: m/s or Pa. */
  value: number
  /** Standard uncertainty from the parameter covariance only, same unit. */
  standardUncertainty: number
  /** Lower end of the interval, same unit. */
  lower: number
  /** Upper end of the interval, same unit. */
  upper: number
}

/** Prediction of the fitted load at one charge; parameter uncertainty only, no model error. */
export interface PowderPrediction {
  /** Charge mass, kg. */
  charge: number
  /** Coverage of the intervals. */
  level: number
  /** Factor on the standard uncertainty that gives the intervals: normal or Student quantile. */
  coverageFactor: number
  /** Muzzle velocity. */
  velocity: PowderPredictionBand
  /** Peak breech pressure. */
  pressure: PowderPredictionBand
  /** Each axis on which the prediction lies outside the fit's `domain`, with its side, absent when inside on all; the velocity and pressure axes check the predicted values. */
  extrapolation?: PowderExtrapolation
  /** `interior` runs of the prediction. */
  runCount: number
}

/** Checks the charge, the level and the conditions of a prediction. */
function checkPrediction(charge: number, level: number, options: PowderPredictionOptions) {
  need(Number.isFinite(charge) && charge > 0, { code: 'chargeNotPositive', params: {} })
  need(level > 0 && level < 1, { code: 'levelOutsideUnit', params: {} })
  need(positive(options.barrelLength), { code: 'barrelLengthNotPositive', params: {} })
  need(positive(options.boreDiameter), { code: 'boreDiameterNotPositive', params: {} })
  need(positive(options.propellantTemperature), {
    code: 'propellantTemperatureNotPositive',
    params: {},
  })
}

/** `fitted` at `charge` and the barrel length, bore and temperature of the prediction; a new bore scales the bore and chamber areas alike, so the chambrage ratio stays. */
function predictionLoad(
  fitted: InteriorLoad,
  charge: number,
  { barrelLength, boreDiameter, propellantTemperature }: PowderPredictionOptions,
): InteriorLoad {
  const { chamber } = fitted
  const scale = boreDiameter === undefined ? 1 : (boreDiameter / chamber.boreDiameter) ** 2
  return {
    ...fitted,
    charge,
    ...(barrelLength === undefined ? {} : { barrel: { ...fitted.barrel, length: barrelLength } }),
    ...(boreDiameter === undefined
      ? {}
      : {
          chamber: {
            ...chamber,
            boreDiameter,
            boreArea: chamber.boreArea * scale,
            ...(chamber.area === undefined ? {} : { area: chamber.area * scale }),
          },
        }),
    ...(propellantTemperature === undefined ? {} : { propellantTemperature }),
  }
}

/** The band of output `i` at `value`: its standard uncertainty along `gradient` and the interval of `quantile`. */
function predictionBand(
  value: number,
  i: number,
  gradient: readonly [number, number][],
  { covariance, quantile }: { covariance: number[][]; quantile: number },
): PowderPredictionBand {
  const variance = gradient.reduce(
    (sum, gj, j) => sum + nth(gj, i) * gradient.reduce((s, gk, k) => s + nth(nth(covariance, j), k) * nth(gk, i), 0),
    0,
  )
  const standardUncertainty = Math.sqrt(Math.max(variance, 0))
  return {
    value,
    standardUncertainty,
    lower: value - quantile * standardUncertainty,
    upper: value + quantile * standardUncertainty,
  }
}

/** Muzzle velocity and peak breech pressure of a fitted powder at `charge`, with the standard uncertainty and interval the covariance of the fitted parameters gives (`apps/docs/docs/models/interior-powder-fit.md`, "Prediction at a charge"), which needs a ladder with more rows than parameters or with velocity sigmas. */
export function predictPowder(fit: PowderFit, charge: number, options: PowderPredictionOptions = {}): PowderPrediction {
  const { level = 0.9, barrelLength, boreDiameter } = options
  checkPrediction(charge, level, options)
  const { covariance } = fit
  if (!covariance) throw new InputError({ code: 'fitNoCovariance', params: {} } satisfies BallisticsIssue)
  const names = fit.parameters.map((p) => p.name)
  const { apply, q } = powderParameterMap(fit.load, names, startPressureFloor(fit.load))
  let runCount = 0
  const run = (theta: number[]): [number, number] => {
    runCount++
    const r = interior(predictionLoad(apply(q(theta)), charge, options), options.options)
    if (!r.valid) throw new PowderFitError('invalid', { charge, result: r })
    return [r.muzzleVelocity, r.peakBreechPressure]
  }
  const zero = names.map(() => 0)
  const [velocity, pressure] = run(zero)
  // gradient of both outputs in the log parameters, by central differences
  const gradient = names.map((_, j): [number, number] => {
    const at = (d: number) => run(zero.map((x, k) => (k === j ? x + d : x)))
    const [vu, pu] = at(1e-3)
    const [vd, pd] = at(-1e-3)
    return [(vu - vd) / 2e-3, (pu - pd) / 2e-3]
  })
  const quantile = fit.weighted
    ? Math.sqrt(chiSquareQuantile(level, 1))
    : studentTwoSidedQuantile(level, fit.degreesOfFreedom)
  const extrapolation = outsideDomain(fit.domain, {
    charge,
    velocity,
    pressure,
    boreDiameter: boreDiameter ?? fit.load.chamber.boreDiameter,
    barrelLength: barrelLength ?? fit.load.barrel.length,
  })
  return {
    charge,
    level,
    coverageFactor: quantile,
    velocity: predictionBand(velocity, 0, gradient, { covariance, quantile }),
    pressure: predictionBand(pressure, 1, gradient, { covariance, quantile }),
    ...(Object.keys(extrapolation).length > 0 ? { extrapolation } : {}),
    runCount,
  }
}
