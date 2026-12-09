/** The charge at which one `interior` run reaches a target (`apps/docs/docs/models/interior-charge-solver.md`): a scan over the charges the case allows brackets it, then Illinois false position (bisection when a step leaves the bracket); the returned run is the one at the returned charge, a simulation, not a charge to load. */
import { nth } from '@rangefoundry/statistics'
import { need } from '../issue.ts'
import type { Settings } from '../settings.ts'

import { solidFillLimit } from './load-file.ts'
import {
  type InteriorLoad,
  type InteriorOptions,
  type InteriorResult,
  type InteriorRun,
  interior,
} from './model.ts'

/** Peak pressure (Pa), muzzle velocity (m/s), load ratio (charge over bulk density times chamber volume), barrel time or bullet lead time (s). */
export type ChargeTargetKind =
  | 'peakPressure'
  | 'muzzleVelocity'
  | 'loadRatio'
  | 'barrelTime'
  | 'bulletLeadTime'

/** `value` in SI: Pa, m/s, 1, s, s. */
export interface ChargeTarget {
  kind: ChargeTargetKind
  value: number
}

/** Relative tolerance on the target value: the solved run is within it of the target. */
export const chargeSolverTolerance = 1e-6

/** Charges of the scan, log-spaced; the root find adds at most `maxIterations` iterations. */
const scanPoints = 32
const maxIterations = 60
/** An iteration runs twice where the false position charge gives no valid run (bisection fallback). */
export const chargeSolverMaxRuns: number = scanPoints + 2 * maxIterations
/** Lowest scanned charge over the highest. */
const scanSpan = 1e-3

/** Options of `solveCharge`. */
export interface ChargeSolverOptions {
  /** Bulk density, kg/m3: needed for the load ratio target. */
  bulkDensity?: number | undefined
  /** Overrides of `interiorDefaults` for every run. */
  options?: Settings<InteriorOptions> | undefined
  /** The model run, `interior` by default; a seam for tests with synthetic curves. */
  run?: ((load: InteriorLoad, options?: Settings<InteriorOptions>) => InteriorResult) | undefined
}

/** Why a run was not valid: `reason` and `field` of `interior`. */
export interface ChargeRunFailure {
  reason: string
  field?: string
}

/** Why `solveCharge` returned no charge. */
export type ChargeRefusal =
  /** No scanned charge gives a valid run with the target defined. */
  | 'noValidRun'
  /** The target is below every scanned value. */
  | 'belowRange'
  /** The target is above every scanned value. */
  | 'aboveRange'
  /** The curve crosses the target more than once, so no charge is unique. */
  | 'notMonotone'
  /** The target lies in the range, but no two neighboring valid runs enclose it. */
  | 'bracketFailed'
  /** `maxIterations` runs did not reach the tolerance. */
  | 'toleranceNotReached'

/** A target value over the scanned charges, with the charge (kg) that gives it. */
export interface ChargeExtreme {
  value: number
  charge: number
}

/** The lowest and highest target value over the valid scanned charges, each with its charge. */
export interface ChargeRange {
  minValue: ChargeExtreme
  maxValue: ChargeExtreme
}

/** Result of `solveCharge`: the charge and its run, or a refusal. */
export type ChargeSolution =
  | {
      reached: true
      /** Charge mass that reaches the target, kg. */
      charge: number
      /** The target quantity of `run`. */
      value: number
      /** The valid run at `charge`. */
      run: InteriorRun
      /** Runs made, scan included. */
      evaluationCount: number
      /** Relative tolerance on the target, `chargeSolverTolerance`. */
      tolerance: number
      /** Reachable values over the scanned charges. */
      reachable: ChargeRange
    }
  | {
      reached: false
      reason: ChargeRefusal
      /** Values over the scanned charges; absent for `noValidRun`. */
      reachable?: ChargeRange
      /** `noValidRun`: `reason` and `field` of the first scanned run that failed. */
      failure?: ChargeRunFailure
      /** Runs made. */
      evaluationCount: number
    }

/** What a target quantity reads besides the run: the charge (kg), the chamber and the bulk density (kg/m³) of the load ratio. */
export interface ChargeTargetInputs {
  charge: number
  load: Pick<InteriorLoad, 'chamber'>
  bulkDensity?: number | undefined
}

/** The target quantity of a valid run, or undefined where it is not defined. */
export function chargeTargetValue(
  kind: ChargeTargetKind,
  run: InteriorRun,
  { charge, load, bulkDensity }: ChargeTargetInputs,
): number | undefined {
  if (kind === 'peakPressure') return run.peakBreechPressure
  if (kind === 'muzzleVelocity') return run.muzzleVelocity
  if (kind === 'barrelTime') return run.barrelTime
  if (kind === 'loadRatio')
    return bulkDensity === undefined ? undefined : charge / (bulkDensity * load.chamber.volume)
  // bullet lead time: muzzle time less the 10 % pressure time, undefined when that is 0
  return run.tenPercentPressureTime > 0 ? run.muzzleTime - run.tenPercentPressureTime : undefined
}

/** Charge above which the run is outside the model: chamber volume, and the solid fill limit. */
export function chargeUpperBound(load: InteriorLoad): number {
  const { chamber, propellant } = load
  // the `chamberVolume` rule of `interior`: solid volume and covolume stay under the chamber volume
  const volume = (0.999 * chamber.volume) / Math.max(1 / propellant.density, propellant.covolume)
  return Math.min(volume, solidFillLimit * propellant.density * chamber.volume)
}

/** A valid run at a charge (kg) with its target value. */
interface Point {
  charge: number
  value: number
  run: InteriorRun
}

/** The point of a valid run, or undefined where its target value is not a finite number. */
function pointAt(
  kind: ChargeTargetKind,
  run: InteriorRun,
  at: ChargeTargetInputs,
): Point | undefined {
  const value = chargeTargetValue(kind, run, at)
  return value !== undefined && Number.isFinite(value)
    ? { charge: at.charge, value, run }
    : undefined
}

/** Runs the model at a charge and counts the runs; keeps the first failure. */
interface Evaluator {
  evaluate: (charge: number) => Point | undefined
  evaluationCount: number
  failure?: ChargeRunFailure
}

function evaluator(
  load: InteriorLoad,
  kind: ChargeTargetKind,
  options: ChargeSolverOptions,
): Evaluator {
  const { bulkDensity, options: runOptions, run: model = interior } = options
  const state: Evaluator = {
    evaluationCount: 0,
    evaluate: (charge) => {
      state.evaluationCount++
      const run = model({ ...load, charge }, runOptions)
      if (!run.valid)
        state.failure ??= {
          reason: run.reason,
          ...(run.field !== undefined && { field: run.field }),
        }
      return run.valid ? pointAt(kind, run, { charge, load, bulkDensity }) : undefined
    },
  }
  return state
}

/** Runs at `scanPoints` log-spaced charges up to `chargeUpperBound`, lowest first; undefined where not valid. */
function scanCharges(load: InteriorLoad, evaluate: Evaluator['evaluate']): (Point | undefined)[] {
  const high = chargeUpperBound(load)
  return Array.from({ length: scanPoints }, (_, i) =>
    evaluate(high * scanSpan ** (1 - i / (scanPoints - 1))),
  )
}

/** Lowest and highest value over the valid scanned runs, each with its charge. */
function reachableRange(valid: readonly Point[]): ChargeRange {
  const extreme = (better: (a: number, b: number) => boolean): ChargeExtreme => {
    const { value, charge } = valid.reduce((m, p) => (better(p.value, m.value) ? p : m))
    return { value, charge }
  }
  return {
    minValue: extreme((a, b) => a < b),
    maxValue: extreme((a, b) => a > b),
  }
}

/** Whether a value is within `chargeSolverTolerance` of the target value. */
const within = (value: number, target: number) =>
  Math.abs(value - target) <= chargeSolverTolerance * target

/** Neighboring valid scan points on opposite sides of the target value. */
function findBrackets(scan: readonly (Point | undefined)[], target: number): [Point, Point][] {
  const brackets: [Point, Point][] = []
  for (let i = 1; i < scan.length; i++) {
    const [a, b] = [scan[i - 1], scan[i]]
    if (a && b && (a.value - target) * (b.value - target) < 0) brackets.push([a, b])
  }
  return brackets
}

/** A bracket (a, b) of the Illinois method with the target differences at its ends. */
interface IllinoisState {
  a: Point
  b: Point
  fa: number
  fb: number
  /** Side the last point replaced, -1 for b and 1 for a. */
  side: -1 | 0 | 1
}

/** The run at the false position charge inside (a, b), at the midpoint where that gives no valid run. */
function evaluateInside(
  { a, b, fa, fb }: IllinoisState,
  evaluate: Evaluator['evaluate'],
): Point | undefined {
  let c = (a.charge * fb - b.charge * fa) / (fb - fa)
  if (!(c > a.charge && c < b.charge)) c = (a.charge + b.charge) / 2
  // a run that is not valid there: bisection
  return evaluate(c) ?? evaluate((a.charge + b.charge) / 2)
}

/** The bracket after the run `p` replaced the end it lies on, the retained end's value halved on a repeat. */
function narrow({ a, b, fa, fb, side }: IllinoisState, p: Point, fc: number): IllinoisState {
  if (Math.sign(fc) === Math.sign(fb))
    return { a, b: p, fa: side === -1 ? fa / 2 : fa, fb: fc, side: -1 }
  return { a: p, b, fa: fc, fb: side === 1 ? fb / 2 : fb, side: 1 }
}

/** Bisection where the false position charge gives no valid run; the run within tolerance of the target value, or the refusal. */
function illinoisRoot(
  bracket: [Point, Point],
  target: number,
  evaluate: Evaluator['evaluate'],
): Point | 'bracketFailed' | 'toleranceNotReached' {
  const [a, b] = bracket
  let state: IllinoisState = { a, b, fa: a.value - target, fb: b.value - target, side: 0 }
  for (let i = 0; i < maxIterations; i++) {
    const p = evaluateInside(state, evaluate)
    if (!p) return 'bracketFailed'
    if (within(p.value, target)) return p
    if (p.charge <= state.a.charge || p.charge >= state.b.charge) break
    state = narrow(state, p, p.value - target)
  }
  return 'toleranceNotReached'
}

/** Checks the target value and the bulk density, which the load ratio target needs. */
function checkChargeTarget(target: ChargeTarget, bulkDensity: number | undefined): void {
  need(Number.isFinite(target.value) && target.value > 0, {
    code: 'targetValueNotPositive',
    params: {},
  })
  need(bulkDensity === undefined || (Number.isFinite(bulkDensity) && bulkDensity > 0), {
    code: 'bulkDensityNotPositive',
    params: {},
  })
  need(target.kind !== 'loadRatio' || bulkDensity !== undefined, {
    code: 'loadRatioTargetNeedsBulkDensity',
    params: {},
  })
}

/** Over the valid points of the scan: refused outside the values they reach and where the value is not monotone in the charge, else a scan point within tolerance or the root of the one bracket. */
function solveInRange(
  scan: readonly (Point | undefined)[],
  valid: Point[],
  target: number,
  runs: Evaluator,
): ChargeSolution {
  const reachable = reachableRange(valid)
  const refuse = (reason: ChargeRefusal) => ({
    reached: false as const,
    reason,
    reachable,
    evaluationCount: runs.evaluationCount,
  })
  if (target < reachable.minValue.value) return refuse('belowRange')
  if (target > reachable.maxValue.value) return refuse('aboveRange')

  const done = (p: Point): ChargeSolution => ({
    reached: true,
    charge: p.charge,
    value: p.value,
    run: p.run,
    evaluationCount: runs.evaluationCount,
    tolerance: chargeSolverTolerance,
    reachable,
  })
  const hit = valid.find((p) => within(p.value, target))
  const brackets = findBrackets(scan, target)
  if (hit && brackets.length <= 1) return done(hit)
  if (brackets.length > 1) return refuse('notMonotone')
  if (brackets.length === 0) return refuse('bracketFailed')

  const root = illinoisRoot(nth(brackets, 0), target, runs.evaluate)
  return typeof root === 'string' ? refuse(root) : done(root)
}

/** The charge at which `interior` reaches `target`, or a refusal with the reason and the values the allowed charges reach; `load.charge` is ignored, and the target `loadRatio` needs `bulkDensity`. */
export function solveCharge(
  load: InteriorLoad,
  target: ChargeTarget,
  options: ChargeSolverOptions = {},
): ChargeSolution {
  checkChargeTarget(target, options.bulkDensity)
  const runs = evaluator(load, target.kind, options)

  const scan = scanCharges(load, runs.evaluate)
  const valid = scan.flatMap((p) => (p ? [p] : []))
  if (valid.length === 0) {
    const { failure, evaluationCount } = runs
    return { reached: false, reason: 'noValidRun', ...(failure && { failure }), evaluationCount }
  }
  return solveInRange(scan, valid, target.value, runs)
}

/** Quantities that rise with the charge: a target above every value they reach lies beyond the highest allowed charge. */
const risesWithCharge: ReadonlySet<ChargeTargetKind> = new Set([
  'peakPressure',
  'muzzleVelocity',
  'loadRatio',
])

/** Of the solutions for several targets of one load, in target order: the first refusal, else the one with the smallest charge, the first on a tie; a rising quantity's `aboveRange` counts as beyond every charge while another target is reached. `limiting` is its index. */
export function limitingCharge(
  solved: readonly { kind: ChargeTargetKind; solution: ChargeSolution }[],
): { solution: ChargeSolution; limiting: number } {
  const charges = solved.map(({ kind, solution: s }) => {
    if (s.reached) return s.charge
    return s.reason === 'aboveRange' && risesWithCharge.has(kind)
      ? Number.POSITIVE_INFINITY
      : Number.NaN
  })
  const refused = charges.findIndex(Number.isNaN)
  // every target beyond: indexOf finds the first, a refusal
  const limiting = refused >= 0 ? refused : charges.indexOf(Math.min(...charges))
  return { solution: nth(solved, limiting).solution, limiting }
}
