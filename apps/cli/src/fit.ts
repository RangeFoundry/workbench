import { fitPowderPooled, type PooledSession, PowderFitError, type PowderFitReason } from '@rangefoundry/ballistics'
import { compareKeys, fromSi, type Powder, toSi } from '@rangefoundry/schema'
import { InputError, nth, percentile as sortedPercentile } from '@rangefoundry/statistics'
import { speedClassBurnForm } from './burn-form-prior.ts'
import { DataError, Refusal } from './errors.ts'
import { type InteriorModel, loadOf, outcomes, predict, printedStructure } from './evaluate.ts'
import { type Records, withoutEstimates } from './records.ts'
import type { Row } from './rows.ts'
import { type Split, splitOf } from './split.ts'
import { percentile } from './stats.ts'
import { familyOf } from './unseen.ts'

/** Why a powder with interior parameters got no fitted value. */
export const notFittedReasons = [
  'unresolved',
  'invalid',
  'not-converged',
  'ill-conditioned',
  'underdetermined',
  'noUsableRow',
] as const satisfies readonly (PowderFitReason | 'noUsableRow')[]

export type NotFitted = (typeof notFittedReasons)[number]

/** The fitted burn coefficient of one powder in record units, with what it was fitted to. */
interface PowderFitValue {
  vivacity: { value: number; standardUncertainty: number }
  /** Fitted over record burn coefficient. */
  factor: number
  rows: number
  cartridges: number
  chiSquarePerDegree: number | null
  iterations: number
  /** With `--exponent family`: the exponent of its family, which the value was fitted at. */
  pressureExponent?: number
  /** With pressure rows: its used rows that print a pressure. */
  pressureRows?: number
  /** With `--energy prior` or `family`: the specific energy laid over the record, J/kg, and where its prior impetus came from. */
  energy?: { value: number; prior: PriorKind }
  /** With `burnForm` `speed-class`: the two-stage burn-form prior laid over the record. */
  burnForm?: NonNullable<Powder['interior']>['burnForm']
}

/** Where a powder's prior impetus came from: its own thermochemistry, the median of its propellant base or of its family, or the median of all. */
type PriorKind = 'own' | 'base' | 'family' | 'pooled'

/** A fitted value with the chi square of its fit, data and prior rows. */
export type Fitted = PowderFitValue & { chiSquare: number }

/** The exponents `--exponent family` chooses from, covering physical sub-unity exponents down to 0.65, exact from integers. */
const exponentGrid = [65, 70, 75, 80, 90, 100, 110, 120, 130].map((k) => k / 100)

/** Weight of the pooled term in a family's choice, in powders; fixed before any result on real rows. */
const shrinkage = 5

/** The basis a row's printed pressure is grouped by, as the metrics group it. */
export const basisOf = (row: Row) => row.pressureBasis ?? 'unstated'

/** What `--pressure-factor` computes one pressure factor per and applies it by. */
export const pressureKeys = ['basis', 'table', 'cartridge', 'table-cartridge'] as const

export type PressureKey = (typeof pressureKeys)[number]

/** The key of a row under each {@link pressureKeys} value, `unstated` for a missing basis or table. */
const keyOf: Record<PressureKey, (row: Row) => string> = {
  basis: basisOf,
  table: (row) => row.table ?? 'unstated',
  cartridge: (row) => row.cartridge,
  'table-cartridge': (row) => `${row.table ?? 'unstated'}/${row.cartridge}`,
}

/** The pressure rows of a fit: the sigma, a fraction of the observed pressure, the key the factors are by, and the factor per key (1 where absent). */
interface PressureRun {
  sigma: number
  by: PressureKey
  factors: Readonly<Record<string, number>>
}

/** The factor of a row's printed pressure, undefined without a pressure or without a factor of its key. */
function factorOf(pressure: PressureRun | undefined, row: Row) {
  const key = pressure && row.pressure !== undefined ? keyOf[pressure.by](row) : undefined
  // own keys only: a key named like an Object.prototype member has no factor
  return pressure && key !== undefined && Object.hasOwn(pressure.factors, key) ? pressure.factors[key] : undefined
}

/** The median of `values`, at least one. */
const medianOf = (values: readonly number[]) =>
  sortedPercentile(
    values.toSorted((a, b) => a - b),
    0.5,
  )

// a fit with large residuals needs one rejected step per factor of 10 to raise the damping before it ends, so fits that had their minimum by 19 ended not-converged at the default 30
const maxIterations = 100

/** A powder's prior on its log specific energy: the center over its record energy, the sigma, and where the center came from. */
type EnergyPrior = { ratio: number; sigma: number; prior: PriorKind }

/** The sigmas of a fit's rows; with `energy`, each powder it holds fits its energy under that prior. */
type FitSettings = {
  velocitySigma: number
  pressure?: PressureRun | undefined
  energy?: ReadonlyMap<string, EnergyPrior> | undefined
}

/** The model a fit runs, its settings and, with `threads`, how it spreads its powders over worker threads. */
type FitRun = FitSettings & { model: InteriorModel; threads?: FitThreads | undefined }

/** One powder fit of a batch: the powder and, with `--exponent family`, the exponent it is fitted at. */
export type FitTask = { id: string; exponent?: number | undefined }

/** Powder fits and what they share: the used rows, the records and the settings, all of which a worker thread can receive. */
export interface FitBatch {
  used: readonly Used[]
  records: Records
  settings: FitSettings
  tasks: readonly FitTask[]
}

/** The fits of the tasks of each batch in order, each as {@link fitTask} gives it; a pool of worker threads that run the model `fitPowders` runs. */
export type FitThreads = (batches: readonly FitBatch[]) => (Fitted | NotFitted)[][]

/** The sessions of one powder's used training rows, one per load without its charge; with `pressure`, a printed pressure over the factor of its key is a point's peak pressure. */
function sessionsOf(
  powder: string,
  rows: readonly Row[],
  records: Records,
  sigmas: { velocity: number; pressure?: PressureRun | undefined },
) {
  const groups = new Map<string, Row[]>()
  for (const r of rows) {
    const key = JSON.stringify([
      r.cartridge,
      r.bullet,
      r.barrel,
      r.coal,
      r.temperature,
      r.session,
      r.rifle,
      r.lot,
      r.table,
      // the start pressure of a stand-in bullet follows its printed construction
      printedStructure(r),
    ])
    groups.set(key, [...(groups.get(key) ?? []), r])
  }
  return [...groups.values()].map((group): PooledSession => {
    const row = nth(group, 0)
    const load = loadOf(row, records)
    // a used outcome had its load built, so this never holds
    if (typeof load === 'string') throw new Error(`no load for a used row: ${load}`)
    return {
      powder,
      // one test barrel per cartridge of a table where the row names no rifle
      rifle: row.rifle ?? [row.cartridge, row.barrel, row.table].join('/'),
      lot: row.lot,
      load,
      ladder: group.map((r) => {
        const point = {
          charge: toSi('mass', r.charge),
          muzzleVelocity: r.velocity,
          velocitySigma: sigmas.velocity * r.velocity,
        }
        const factor = factorOf(sigmas.pressure, r)
        if (!sigmas.pressure || factor === undefined || r.pressure === undefined) return point
        const peak = toSi('pressure', r.pressure) / factor
        return { ...point, peakPressure: peak, pressureSigma: sigmas.pressure.sigma * peak }
      }),
    }
  })
}

/** `model` with a thrown `InputError` returned as an invalid run. */
const refusedAsInvalid =
  (model: InteriorModel): InteriorModel =>
  (load, options) => {
    try {
      return model(load, options)
    } catch (error) {
      // `predict` reads this throw as a refused row; in the fit it would end the whole run instead of listing the powder
      if (error instanceof InputError) return { valid: false, reason: 'input' }
      throw error
    }
  }

/** A powder to fit: its id, its record burn coefficient and the one its records start it at. */
type Target = { id: string; record: number; start: number }

/** The fit of one powder under `run` whose record burn coefficient is `target.record` and whose `records` start it at `target.start`, independent of the other powders, or why it failed. */
function fitOne(target: Target, rows: readonly Row[], records: Records, run: FitRun): Fitted | NotFitted {
  if (rows.length === 0) return 'noUsableRow'
  try {
    return fittedOf(target, rows, records, run)
  } catch (error) {
    if (error instanceof PowderFitError) return error.reason
    throw error
  }
}

/** The pooled fit of one powder's sessions under `model`, its energy fitted too with `prior`. */
function pooledFit(
  id: string,
  sessions: readonly PooledSession[],
  model: InteriorModel,
  prior: EnergyPrior | undefined,
) {
  const initial = nth(sessions, 0).load.propellant.specificEnergy
  return fitPowderPooled(sessions, {
    interior: refusedAsInvalid(model),
    maxIterations,
    ...(prior && {
      parameters: ['burnRate', 'energy'],
      priors: { [id]: { energy: { value: initial * prior.ratio, sigma: prior.sigma } } },
    }),
  })
}

/** The chi square per degree of freedom of a pooled fit, null without a degree. */
function perDegreeOf(fit: ReturnType<typeof fitPowderPooled>) {
  // each rifle, lot or energy parameter has one prior row, so this is all rows, data and prior, over all rows minus all parameters
  const degrees =
    fit.degreesOfFreedom +
    fit.parameters.filter((p) => p.kind === 'rifle' || p.kind === 'lot' || p.kind === 'energy').length
  return degrees > 0 ? fit.chiSquare / degrees : null
}

/** {@link fitOne} of a powder with rows, throwing a `PowderFitError` where its fit fails. */
function fittedOf({ id, record, start }: Target, rows: readonly Row[], records: Records, run: FitRun): Fitted {
  const sessions = sessionsOf(id, rows, records, {
    velocity: run.velocitySigma,
    pressure: run.pressure,
  })
  const prior = run.energy?.get(id)
  const fit = pooledFit(id, sessions, run.model, prior)
  const burn = fit.parameters.find((p) => p.kind === 'burnRate' && p.group === id)
  if (!burn) throw new Error(`no burn coefficient in the fit of ${id}`)
  const factor = (burn.value / burn.initial) * (start / record)
  const value = record * factor
  const energy = fit.parameters.find((p) => p.kind === 'energy')
  const perDegree = perDegreeOf(fit)
  // the usual scaling of a covariance when the residuals are larger than the assumed sigma
  const scale = Math.sqrt(Math.max(1, perDegree ?? 1))
  return {
    vivacity: {
      value,
      standardUncertainty: (burn.standardUncertainty / burn.value) * scale * value,
    },
    factor,
    rows: rows.length,
    cartridges: new Set(rows.map((r) => r.cartridge)).size,
    chiSquarePerDegree: perDegree,
    iterations: fit.iterations,
    ...(run.pressure && {
      pressureRows: rows.filter((r) => factorOf(run.pressure, r) !== undefined).length,
    }),
    ...(prior &&
      energy && {
        energy: {
          value: recordEnergyOf(records, id) * (energy.value / energy.initial),
          prior: prior.prior,
        },
      }),
    chiSquare: fit.chiSquare,
  }
}

/** A used training row with the peak pressure (Pa) the model predicts for it at the record values. */
type Used = { row: Row; pressure: number }

/** The interior parameters of a powder of `records` the fit holds, which all have them. */
function interiorOf(records: Records, id: string) {
  const interior = records.powders.get(id)?.interior
  if (!interior) throw new Error(`no interior parameters of the fitted powder ${id}`)
  return interior
}

const recordEnergyOf = (records: Records, id: string) => interiorOf(records, id).energy.value

// the force constant (gamma - 1) E, which powders of different gamma share where their energies differ
const impetusOf = (records: Records, id: string) => {
  const interior = interiorOf(records, id)
  return (interior.gamma - 1) * interior.energy.value
}

/** Used rows and cartridges at which a powder's energy prior has the full family spread. */
const fullWeight = { rows: 20, cartridges: 4 }

/** Fewest reference powders a family needs for its own center and spread. */
const familyMinimum = 5

/** Floor of a spread of ln impetus. */
const spreadFloor = 0.02

/** Median impetus of `impetus`, J/kg, and spread of its log: 1.4826 times the median absolute deviation (the sigma of a normal), at least {@link spreadFloor}. */
function centerOf(impetus: readonly number[]) {
  const logs = impetus.map(Math.log)
  const middle = medianOf(logs)
  const deviation = medianOf(logs.map((x) => Math.abs(x - middle)))
  return {
    impetus: medianOf(impetus),
    sigma: Math.max(spreadFloor, 1.4826 * deviation),
    powders: impetus.length,
  }
}

/** With `energy` `family`: per powder of `ids` with used rows, a prior on its log energy centered on the median record impetus of its family's reference powders (the powders of full weight; with fewer than {@link familyMinimum} of them, all reference powders), with that set's spread times the root of its weight min(1, rows / 20, cartridges / 4), so it tightens as its usable data falls; a `Refusal` without a reference powder. */
function familyEnergyPriors(ids: readonly string[], used: readonly Used[], records: Records) {
  const weights = new Map(
    ids.map((id) => {
      const rows = used.filter((u) => u.row.powder === id).map((u) => u.row)
      const cartridges = new Set(rows.map((r) => r.cartridge)).size
      return [id, Math.min(1, rows.length / fullWeight.rows, cartridges / fullWeight.cartridges)]
    }),
  )
  const reference = ids.filter((id) => weights.get(id) === 1)
  if (reference.length === 0)
    throw new Refusal(
      `--energy family needs a powder with ${fullWeight.rows} rows the fit uses over ${fullWeight.cartridges} cartridges or more`,
    )
  const family = (id: string) => familyOf(records.powders.get(id))
  const pooled = centerOf(reference.map((id) => impetusOf(records, id)))
  const families: Record<string, ReturnType<typeof centerOf>> = Object.fromEntries(
    [...new Set(reference.map(family))].toSorted(compareKeys).flatMap((name) => {
      const members = reference.filter((id) => family(id) === name)
      return members.length >= familyMinimum ? [[name, centerOf(members.map((id) => impetusOf(records, id)))]] : []
    }),
  )
  const priors = new Map(
    ids.flatMap((id): [string, EnergyPrior][] => {
      const weight = weights.get(id) ?? 0
      // a powder without used rows is not fitted
      if (weight === 0) return []
      const own = Object.hasOwn(families, family(id)) ? families[family(id)] : undefined
      const center = own ?? pooled
      return [
        [
          id,
          {
            ratio: center.impetus / impetusOf(records, id),
            sigma: center.sigma * Math.sqrt(weight),
            prior: own ? 'family' : 'pooled',
          },
        ],
      ]
    }),
  )
  return { priors, summary: { fullWeight, familyMinimum, families, pooled } }
}

/** The powder of `task` fitted under `model` to its rows of `batch`, at its record exponent or at the task's exponent `n` from the start value that belongs to `n`, which its fitted value then carries. */
export function fitTask({ id, exponent: n }: FitTask, { used, records, settings }: FitBatch, model: InteriorModel) {
  const run = { ...settings, model }
  const own = used.filter((u) => u.row.powder === id)
  const rows = own.map((u) => u.row)
  const interior = interiorOf(records, id)
  const record = interior.vivacity.value
  if (n === undefined || rows.length === 0) return fitOne({ id, record, start: record }, rows, records, run)
  const pressures = own.map((u) => u.pressure)
  const typical = medianOf(pressures) / 2
  const reference = toSi('pressure', interior.referencePressure.value)
  // the rate is B (p / p_ref)^n, so a coefficient fitted at one exponent is off by a large factor at another and the solver would start in runs it cannot use
  const start = record * (typical / reference) ** (interior.pressureExponent - n)
  const at = withFit(records, {
    powders: { [id]: { vivacity: { value: start }, pressureExponent: n } },
    notFitted: {},
  })
  const fit = fitOne({ id, record, start }, rows, at, run)
  return typeof fit === 'string' ? fit : { ...fit, pressureExponent: n }
}

/** The exponents a run fits each powder at: one per function, the record's for `undefined`. */
type ExponentsOf = readonly (((id: string) => number) | undefined)[]

/** Each powder at its record exponent. */
const recordExponent: ExponentsOf = [undefined]

/** Each powder at each exponent of the grid. */
const gridExponents: ExponentsOf = exponentGrid.map((n) => () => n)

/** The batch of `fitEach`: per function of `exponentsOf`, each powder of `ids` on its rows of `used`. */
function batchOf(
  ids: readonly string[],
  used: readonly Used[],
  records: Records,
  { exponentsOf, ...settings }: FitSettings & { exponentsOf: ExponentsOf },
): FitBatch {
  return {
    used: used.filter((u) => ids.includes(u.row.powder)),
    records,
    settings,
    tasks: exponentsOf.flatMap((exponentOf) => ids.map((id) => ({ id, exponent: exponentOf?.(id) }))),
  }
}

/** Per function of `exponentsOf`, the fit of each powder of `ids` from `fits`, the fits of the tasks of {@link batchOf}. */
const mapsOf = (ids: readonly string[], exponentsOf: ExponentsOf, fits: readonly (Fitted | NotFitted)[]) =>
  exponentsOf.map(
    (_, k) => new Map(ids.map((id, i): [string, Fitted | NotFitted] => [id, nth(fits, k * ids.length + i)])),
  )

/** The fits of each of `batches` by {@link fitTask}, on `threads` where they hold two tasks or more and no free run, a function no thread can receive. */
function fitBatches(batches: readonly FitBatch[], model: InteriorModel, threads: FitThreads | undefined) {
  const tasks = batches.reduce((n, b) => n + b.tasks.length, 0)
  return threads && tasks > 1 && !batches.some((b) => b.records.freeRun)
    ? threads(batches)
    : batches.map((b) => b.tasks.map((task) => fitTask(task, b, model)))
}

/** Per function of `run.exponentsOf` (default one at the record exponent), each powder of `ids` fitted to its rows of `used` by {@link fitTask}, all one batch. */
function fitEach(
  ids: readonly string[],
  used: readonly Used[],
  records: Records,
  run: FitRun & { exponentsOf?: ExponentsOf | undefined },
) {
  const { model, threads, exponentsOf = recordExponent, ...settings } = run
  const batch = batchOf(ids, used, records, { ...settings, exponentsOf })
  return mapsOf(ids, exponentsOf, nth(fitBatches([batch], model, threads), 0))
}

/** The grid index of least `objective`; a tie goes to the index nearer `pooled` (by default to the smaller exponent), then to the smaller exponent. */
const best = (objective: readonly number[], pooled = 0) =>
  nth(
    objective
      .map((value, k) => ({ value, k }))
      .toSorted((a, b) => a.value - b.value || Math.abs(a.k - pooled) - Math.abs(b.k - pooled) || a.k - b.k),
    0,
  ).k

/** The value of `key` in `map`, which holds it. */
function entryOf<V>(map: ReadonlyMap<string, V>, key: string): V {
  const value = map.get(key)
  if (value === undefined) throw new Error(`no entry ${key}`)
  return value
}

/** The chi square of a powder `fit` holds a fitted value of. */
function chiSquareOf(fit: ReadonlyMap<string, Fitted | NotFitted>, id: string) {
  const value = entryOf(fit, id)
  if (typeof value === 'string') throw new Error(`${id} was not fitted`)
  return value.chiSquare
}

/** Each powder fitted at the grid exponent its family chooses from `fits`, its fits at {@link gridExponents}, the choice (per family the least sum of its powders' chi squares plus `shrinkage` times the mean over all powders, over the powders fitted at every grid value) and the chosen exponent of a powder of `ids`. */
function familyExponents(ids: readonly string[], records: Records, fits: readonly Map<string, Fitted | NotFitted>[]) {
  const entered = ids.filter((id) => fits.every((f) => typeof f.get(id) === 'object'))
  if (entered.length === 0)
    throw new Refusal(
      'no powder was fitted at every exponent of the grid, so none can be chosen; fit without --exponent lists the powders not fitted at the record exponent',
    )
  const sums = (of: readonly string[]) => fits.map((f) => of.reduce((s, id) => s + chiSquareOf(f, id), 0))
  const mean = sums(entered).map((s) => s / entered.length)
  const pooled = best(mean)
  const family = (id: string) => familyOf(records.powders.get(id))
  const chosen = new Map(
    [...new Set(ids.map(family))].toSorted(compareKeys).map((name) => {
      const members = entered.filter((id) => family(id) === name)
      const objective = sums(members).map((s, k) => s + shrinkage * nth(mean, k))
      return [name, { k: best(objective, pooled), powders: members.length }]
    }),
  )
  // every family of `ids` has a choice
  const k = (id: string) => entryOf(chosen, family(id)).k
  return {
    fits: new Map(ids.map((id): [string, Fitted | NotFitted] => [id, entryOf(nth(fits, k(id)), id)])),
    exponentOf: (id: string) => nth(exponentGrid, k(id)),
    summary: {
      grid: exponentGrid,
      shrinkage,
      pooled: nth(exponentGrid, pooled),
      families: Object.fromEntries(
        [...chosen].map(([name, c]) => [name, { exponent: nth(exponentGrid, c.k), powders: c.powders }]),
      ),
    },
  }
}

/** Each powder fitted at the exponent `choice` gives its family, as {@link familyExponents} would fit it on the rows that choice was made on; a `Refusal` for a family the choice lacks. */
function givenFamilies(
  ids: readonly string[],
  records: Records,
  choice: FamilyChoice,
  fitAt: (exponentOf: (id: string) => number) => Map<string, Fitted | NotFitted>,
) {
  const exponentOf = (id: string) => {
    const name = familyOf(records.powders.get(id))
    const family = Object.hasOwn(choice.families, name) ? choice.families[name] : undefined
    if (!family) throw new Refusal(`the --family fit has no exponent for the family ${name}`)
    return family.exponent
  }
  for (const id of ids) exponentOf(id)
  return {
    fits: fitAt(exponentOf),
    exponentOf,
    summary: {
      grid: choice.grid,
      shrinkage: choice.shrinkage,
      pooled: choice.pooled,
      families: choice.families,
    },
  }
}

/** The fitted values and the reasons of the powders not fitted, from the fits of `fitEach`. */
function fittedAndNot(fits: ReadonlyMap<string, Fitted | NotFitted>) {
  const powders: Record<string, PowderFitValue> = {}
  const notFitted: Record<string, NotFitted> = {}
  for (const [id, fit] of fits) {
    if (typeof fit === 'string') notFitted[id] = fit
    else {
      const { chiSquare: _, ...value } = fit
      powders[id] = value
    }
  }
  return { powders, notFitted }
}

/** Per key `by` of the `used` rows that print a pressure, of the powders `velocities.fit` holds, the exponential of the median log of printed over model peak pressure under that fit laid over `velocities.records`, and their number, keys sorted. */
function pressureFactors(
  used: readonly Used[],
  velocities: { records: Records; fit: ReturnType<typeof fittedAndNot> },
  model: InteriorModel,
  by: PressureKey,
) {
  const { fit } = velocities
  const fitted = withFit(velocities.records, fit)
  const keys = new Map<string, number[]>()
  for (const { row: r } of used) {
    if (r.pressure === undefined || !Object.hasOwn(fit.powders, r.powder)) continue
    const p = predict(r, fitted, model)
    if (!('pressure' in p)) continue
    const log = Math.log(toSi('pressure', r.pressure) / p.pressure)
    const key = keyOf[by](r)
    keys.set(key, [...(keys.get(key) ?? []), log])
  }
  // the median: a misprinted row or a powder with a minority of the key's rows does not move the factor of the others
  return Object.fromEntries(
    [...keys]
      .toSorted(([a], [b]) => compareKeys(a, b))
      .map(([key, list]) => [key, { factor: Math.exp(medianOf(list)), rows: list.length }]),
  )
}

/** The choice of `exponent` `family`: the grid, the shrinkage, the pooled exponent and per family its exponent and the powders that entered its sum. */
interface FamilyChoice {
  grid: number[]
  shrinkage: number
  pooled: number
  families: Record<string, { exponent: number; powders: number }>
}

/** What a fit of the powders gives: the fitted values, the powders not fitted, and what each option chose. */
export interface PowdersFit {
  powders: Record<string, PowderFitValue>
  notFitted: Record<string, NotFitted>
  exponent?: FamilyChoice
  /** With `pressureSigma`: the sigma, the key of `pressureFactor` and per key its factor and rows. */
  pressure?: {
    sigma: number
    by: PressureKey
    factors: Record<string, { factor: number; rows: number }>
  }
  /** With `energy` `prior`: the chosen energy-level factor, the grid, the objective per factor, the rows of the objective and the kinds of prior taken. */
  energy?: {
    factor: number
    grid: number[]
    objective: (number | null)[]
    pressureRows: number
    priors: { own: number; byBase: number; pooled: number }
  }
  /** With `energy` `prior`: `<powder id>=<prior impetus>` of each powder the rows name that has interior parameters, for the model version. */
  priorLines?: string[]
  /** With `energy` `family`: the data of full prior weight, the fewest reference powders of a family, and the center and spread per family that has them and over all reference powders. */
  energyFamily?: ReturnType<typeof familyEnergyPriors>['summary']
}

/** The options of {@link fitPowders}. */
interface PowdersFitOptions {
  /** A fraction of the velocity. */
  velocitySigma: number
  exponent?: 'family' | undefined
  /** With `exponent` `family`: the choice of an earlier run on the same rows, records and build, which then only fits each burn coefficient at it. */
  family?: FamilyChoice | undefined
  pressureSigma?: number | undefined
  pressureFactor?: PressureKey | undefined
  /** With `pressureSigma`: fit pressures directly at factor 1 instead of dividing by the velocity-fit median ratio. */
  directPressure?: boolean | undefined
  /** Lay the speed-class progressivity burn-form prior over each powder before fitting. */
  burnForm?: 'speed-class' | undefined
  energy?: 'prior' | 'family' | undefined
  /** The splits whose rows are fitted; default `training`. */
  splits?: readonly Split[] | undefined
  /** Without `energy` `prior`: the powders fitted, of those the rows name; default all. The energy priors still come from all. */
  powders?: readonly string[] | undefined
  /** Worker threads that run `model`, over which the fits spread their powders with the same result; one thread without. */
  threads?: FitThreads | undefined
}

/** `records` with the speed-class burn-form prior laid over every powder that has interior parameters. */
function withSpeedClassBurnForm(records: Records): Records {
  const powders = new Map(records.powders)
  for (const [id, powder] of powders) {
    if (!powder.interior) continue
    powders.set(id, { ...powder, interior: { ...powder.interior, burnForm: speedClassBurnForm(powder) } })
  }
  return { ...records, powders }
}

/** Attaches the applied burn-form prior to each fitted powder when `burnForm` is enabled. */
function attachBurnForms(fit: PowdersFit, records: Records, enabled: boolean): PowdersFit {
  if (!enabled) return fit
  const powders = Object.fromEntries(
    Object.entries(fit.powders).map(([id, value]) => {
      const form = records.powders.get(id)?.interior?.burnForm
      return [id, form ? { ...value, burnForm: form } : value]
    }),
  )
  return { ...fit, powders }
}

/** The burn coefficient of each powder with interior parameters the rows name, fitted under `model` to its training rows that model can run, velocities corrected to the muzzle; `velocitySigma` is a fraction of the velocity; `exponent` `family` fits each at the pressure exponent its family chooses; with `pressureSigma`, a fraction of the pressure, the printed pressures over the factor of their key of `pressureFactor` (default the basis, or 1 with `directPressure`) join a second fit; `energy` `prior` takes each powder's energy from its prior impetus, `family` fits it under the prior of {@link familyEnergyPriors}. */
export function fitPowders(
  rows: readonly Row[],
  records: Records,
  model: InteriorModel,
  options: PowdersFitOptions,
): PowdersFit {
  const useBurnForm = options.burnForm === 'speed-class'
  const prepared = useBurnForm ? withSpeedClassBurnForm(records) : records
  const fit =
    options.energy === 'prior'
      ? fitWithPrior(rows, prepared, model, options)
      : fitAtRecordEnergy(rows, prepared, model, options)
  return attachBurnForms(fit, prepared, useBurnForm)
}

/** The fits of the powders of `ids` at the exponent the choice `family` gives their family, or at the one {@link familyExponents} chooses without it. */
function exponentChoice(
  ids: readonly string[],
  records: Records,
  family: FamilyChoice | undefined,
  fitAt: (exponentsOf: ExponentsOf) => Map<string, Fitted | NotFitted>[],
) {
  if (family) return givenFamilies(ids, records, family, (exponentOf) => nth(fitAt([exponentOf]), 0))
  return familyExponents(ids, records, fitAt(gridExponents))
}

/** Unit pressure factors (1.0) per key `by` of the pressured rows, used when `directPressure` fits pressures without rescaling. */
function unitPressureFactors(used: readonly Used[], fit: ReturnType<typeof fittedAndNot>, by: PressureKey) {
  const counts = new Map<string, number>()
  for (const { row: r } of used) {
    if (r.pressure === undefined || !Object.hasOwn(fit.powders, r.powder)) continue
    const key = keyOf[by](r)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return Object.fromEntries(
    [...counts].toSorted(([a], [b]) => compareKeys(a, b)).map(([key, rows]) => [key, { factor: 1, rows }]),
  )
}

/** The fit with the printed pressures: per key of `settings.factor` (default the basis) the factor of the `used` rows against the fit to the velocities (or 1 when `direct` is set), and the fit of `fitAt` with the pressures over those factors. */
function pressureFit(
  used: readonly Used[],
  velocities: { records: Records; fit: ReturnType<typeof fittedAndNot> },
  settings: { model: InteriorModel; sigma: number; factor: PressureKey | undefined; direct?: boolean | undefined },
  fitAt: (pressure: PressureRun) => Map<string, Fitted | NotFitted>,
) {
  const { sigma, direct } = settings
  const by = settings.factor ?? 'basis'
  // the factor is what the key has in common against the model fitted to velocities (the measuring method, the source, what the model lacks), so the pressure rows move a powder's burn coefficient only by its own deviation from the median of its key; fitted together with the pressures, the burn coefficients would take part of that common offset
  const factors = direct
    ? unitPressureFactors(used, velocities.fit, by)
    : pressureFactors(used, velocities, settings.model, by)
  const pressure = {
    sigma,
    by,
    factors: Object.fromEntries(Object.entries(factors).map(([k, f]) => [k, f.factor])),
  }
  return { fit: fittedAndNot(fitAt(pressure)), pressure: { sigma, by, factors } }
}

/** The used rows of the `splits` with the peak pressure the model predicts at the record values, and the powders with interior parameters the rows name, sorted. */
function usedAndIds(rows: readonly Row[], records: Records, model: InteriorModel, splits: readonly Split[]) {
  const used = outcomes(rows, records, model, splits).flatMap((o) =>
    'velocity' in o.prediction ? [{ row: o.row, pressure: o.prediction.pressure }] : [],
  )
  const ids = [...new Set(rows.map((r) => r.powder))]
    .toSorted(compareKeys)
    .filter((id) => records.powders.get(id)?.interior)
  return { used, ids }
}

/** The ids of `ids` among `powders`, all without it. */
const only = (ids: readonly string[], powders: readonly string[] | undefined) =>
  powders ? ids.filter((id) => powders.includes(id)) : ids

/** What a fit at the energies of `records` fits: the used rows, the powders, the energy priors with `energy` `family`, and the run. */
function preparedFit(rows: readonly Row[], records: Records, model: InteriorModel, options: PowdersFitOptions) {
  const { used, ids } = usedAndIds(rows, records, model, options.splits ?? ['training'])
  const energy = options.energy === 'family' ? familyEnergyPriors(ids, used, records) : undefined
  const run = { model, velocitySigma: options.velocitySigma, energy: energy?.priors, threads: options.threads }
  return { records, used, fitted: only(ids, options.powders), energy, run }
}

type Prepared = ReturnType<typeof preparedFit>

/** The fits of the powders of a prepared fit per function of `exponentsOf` (default the record's), with `pressure` its pressure rows. */
type FitAt = (exponentsOf?: ExponentsOf, pressure?: PressureRun) => Map<string, Fitted | NotFitted>[]

/** As {@link fitPowders}, at the energies of `records`, or from them under the family prior with `energy` `family`. */
function fitAtRecordEnergy(
  rows: readonly Row[],
  records: Records,
  model: InteriorModel,
  options: PowdersFitOptions,
): PowdersFit {
  const prep = preparedFit(rows, records, model, options)
  return fittedFrom(prep, options, (exponentsOf, pressure) =>
    fitEach(prep.fitted, prep.used, prep.records, { ...prep.run, pressure, exponentsOf }),
  )
}

/** {@link fitAtRecordEnergy} of the prepared `prep`, its powders fitted by `fitAt`. */
function fittedFrom(prep: Prepared, options: PowdersFitOptions, fitAt: FitAt): PowdersFit {
  const { records, used, fitted, energy, run } = prep
  const { model } = run
  // the family choice reads velocities only, so pressure rows move burn coefficients, not exponents
  const family =
    options.exponent === 'family' ? exponentChoice(fitted, records, options.family, (of) => fitAt(of)) : undefined
  const velocities = fittedAndNot(family?.fits ?? nth(fitAt(), 0))
  const choices = {
    ...(family && { exponent: family.summary }),
    ...(energy && { energyFamily: energy.summary }),
  }
  const { pressureSigma } = options
  if (pressureSigma === undefined) return { ...velocities, ...choices }
  const { fit, pressure } = pressureFit(
    used,
    { records, fit: velocities },
    { model, sigma: pressureSigma, factor: options.pressureFactor, direct: options.directPressure },
    (p) => nth(fitAt([family?.exponentOf], p), 0),
  )
  return { ...fit, ...choices, pressure }
}

/** Own impetus of a powder: thermochemistry impetus when present, else (gamma - 1) times published heat of explosion. */
function ownImpetusOf(powder: Powder): number | undefined {
  const impetus = powder.thermochemistry?.impetus.value
  if (impetus !== undefined) return impetus
  if (powder.heatOfExplosion !== undefined && powder.interior !== undefined)
    return (powder.interior.gamma - 1) * powder.heatOfExplosion.value
  return undefined
}

/** The prior impetus of a powder of `records`, J/kg, and its kind; a `DataError` without a powder with a thermochemistry or published heat of explosion. */
function priorsOf(records: Records) {
  const own = [...records.powders.values()].flatMap((p) => {
    const impetus = ownImpetusOf(p)
    return impetus !== undefined ? [{ base: p.propellantBase, impetus }] : []
  })
  const pooled = percentile(
    own.map((o) => o.impetus),
    0.5,
  )
  if (pooled === undefined) throw new DataError('--energy prior needs a powder record with a thermochemistry')
  return (powder: Powder): { value: number; prior: PriorKind } => {
    const impetus = ownImpetusOf(powder)
    if (impetus !== undefined) return { value: impetus, prior: 'own' }
    const ofBase = own.filter((o) => o.base !== undefined && o.base === powder.propellantBase)
    const base = percentile(
      ofBase.map((o) => o.impetus),
      0.5,
    )
    return base === undefined ? { value: pooled, prior: 'pooled' } : { value: base, prior: 'base' }
  }
}

/** Each powder the rows name that has interior parameters, with its prior impetus. */
function namedPriors(rows: readonly Row[], records: Records) {
  const priorOf = priorsOf(records)
  return [...new Set(rows.map((r) => r.powder))].flatMap((id) => {
    const powder = records.powders.get(id)
    return powder?.interior ? [{ powder, interior: powder.interior, prior: priorOf(powder) }] : []
  })
}

const priorLine = (n: Named) => `${n.powder.id}=${n.prior.value}`

/** The `priorLines` a fit with `energy` `prior` of `rows` on `records` gives. */
export const priorLines = (rows: readonly Row[], records: Records) => namedPriors(rows, records).map(priorLine)

// the model's impetus is (gamma - 1) times its energy, so the prior fixes the impetus and the model's own gamma turns it into the energy
const energyOf = (level: number, impetus: number, gamma: number) => (level * impetus) / (gamma - 1)

// an effective energy-level factor: it takes whatever separates the thermochemical impetus from the level the model needs (heat to the bore, what the lumped model leaves out, how the pressures were measured)
const levels = Array.from({ length: 9 }, (_, i) => (60 + 5 * i) / 100)

type Named = ReturnType<typeof namedPriors>[number]

/** `records` with each powder of `named` at its prior impetus times `level` and at a burn coefficient that starts near the fit. */
function atLevel(records: Records, named: readonly Named[], level: number): Records {
  const powders = new Map(records.powders)
  for (const { powder, interior, prior } of named) {
    const energy = energyOf(level, prior.value, interior.gamma)
    // more energy needs a slower burn for the same velocity; 3.5 is about the ratio of the velocity's sensitivities to energy and burn rate (0.55 / 0.15), enough to start near
    const vivacity = interior.vivacity.value * (interior.energy.value / energy) ** 3.5
    powders.set(powder.id, {
      ...powder,
      interior: {
        ...interior,
        energy: { ...interior.energy, value: energy },
        vivacity: { ...interior.vivacity, value: vivacity },
      },
    })
  }
  return { ...records, powders }
}

/** What {@link fitWithPrior} fits at each energy-level factor: the rows, the records, the model, the options of the fit, the powders with their prior impetus and the rows that print a pressure. */
interface PriorRun {
  rows: readonly Row[]
  records: Records
  model: InteriorModel
  options: PowdersFitOptions
  named: readonly Named[]
  pressured: readonly Row[]
}

/** The fit at energy-level factor `level`, prepared as `prep` and fitted by `fitAt`, and per row of `at.pressured` the absolute log ratio of its fitted over its printed peak pressure, undefined without one. */
function runAt(level: number, at: PriorRun, prep: Prepared, fitAt: FitAt) {
  let fit: PowdersFit
  try {
    fit = fittedFrom(prep, at.options, fitAt)
  } catch (error) {
    // a factor at which no powder was fitted at every exponent cannot choose one, so it does not take part
    if (!(error instanceof Refusal)) throw error
    return {
      level,
      fit: { powders: {}, notFitted: {} },
      logRatios: at.pressured.map(() => undefined),
    }
  }
  const fitted = withFit(prep.records, fit)
  // by position in `pressured`; a powder not fitted loses its interior parameters in withFit, so its rows give no peak
  const logRatios = at.pressured.map((row) => {
    const p = predict(row, fitted, at.model)
    return 'velocity' in p && row.pressure !== undefined
      ? Math.abs(Math.log(fromSi('pressure', p.pressure) / row.pressure))
      : undefined
  })
  return { level, fit, logRatios }
}

type LevelRun = ReturnType<typeof runAt>

/** The run of each factor of `levels`, the fits of all factors one set of batches, so that a fit of few powders still spreads over the threads. */
function levelRuns(at: PriorRun) {
  const { velocitySigma, exponent, threads } = at.options
  const prepared = levels.map((level) =>
    preparedFit(at.rows, atLevel(at.records, at.named, level), at.model, at.options),
  )
  const planned = exponent === 'family' ? gridExponents : recordExponent
  const batches = prepared.map((prep) =>
    batchOf(prep.fitted, prep.used, prep.records, { velocitySigma, exponentsOf: planned }),
  )
  const fits = fitBatches(batches, at.model, threads)
  return levels.map((level, k) => {
    const prep = nth(prepared, k)
    const maps = mapsOf(prep.fitted, planned, nth(fits, k))
    return runAt(level, at, prep, (exponentsOf = recordExponent) => {
      if (exponentsOf !== planned) throw new Error('a fit asked for exponents its factor did not fit')
      return maps
    })
  })
}

/** Per run the median log ratio over the rows of `pressured` every run that takes part has a ratio of, null for a run that does not take part, and the number of those rows; a `Refusal` without a run that takes part or without such a row. */
function objectiveOf(runs: readonly LevelRun[], pressured: readonly Row[]) {
  const everFitted = new Set(runs.flatMap((r) => Object.keys(r.fit.powders)))
  if (everFitted.size === 0)
    throw new Refusal(
      '--energy prior: no powder was fitted at any energy-level factor; fit without --energy lists the powders not fitted at the record energy',
    )
  const takesPart = runs.map((r) => Object.keys(r.fit.powders).length >= 0.9 * everFitted.size)
  if (!takesPart.includes(true))
    throw new Refusal('--energy prior: no energy-level factor has 90 % of the powders fitted at any factor fitted')
  // the same rows at every factor, so a factor cannot win by losing the rows of a powder it fails to fit
  const common = pressured.flatMap((_, i) =>
    runs.every((r, k) => !takesPart[k] || r.logRatios[i] !== undefined) ? [i] : [],
  )
  if (common.length === 0)
    throw new Refusal('--energy prior: no fitted powder has a training row with a pressure to compare')
  const objective = runs.map((r, k) => (takesPart[k] ? medianOf(common.flatMap((i) => r.logRatios[i] ?? [])) : null))
  return { objective, rows: common.length }
}

/** The index of the least value of `objective`, the last of equal ones; undefined without a value. */
function leastIndex(objective: readonly (number | null)[]) {
  let index: number | undefined
  for (const [i, o] of objective.entries())
    if (o !== null && (index === undefined || o <= (objective[index] ?? o))) index = i
  return index
}

/** The fitted values of the run `chosen`, each with its factor over its record burn coefficient and its energy at the run's factor. */
function priorFitValues(chosen: LevelRun, named: readonly Named[]) {
  const byId = new Map(named.map((n) => [n.powder.id, n]))
  const powders: Record<string, PowderFitValue> = {}
  for (const [id, p] of Object.entries(chosen.fit.powders)) {
    const n = byId.get(id)
    if (!n) continue
    powders[id] = {
      ...p,
      factor: p.vivacity.value / n.interior.vivacity.value,
      energy: {
        value: energyOf(chosen.level, n.prior.value, n.interior.gamma),
        prior: n.prior.prior,
      },
    }
  }
  return powders
}

/** As {@link fitPowders}, with each powder's energy from its prior impetus times one energy-level factor of `levels`, the one whose fitted peak pressures are nearest the printed ones of the training rows (median absolute log ratio over the same rows at every factor that takes part); with `exponent` `family`, the family choice runs at each factor; a `DataError` without a training row that prints a pressure. */
function fitWithPrior(
  rows: readonly Row[],
  records: Records,
  model: InteriorModel,
  options: PowdersFitOptions,
): PowdersFit {
  const splits = options.splits ?? ['training']
  const pressured = rows.filter((r) => r.pressure !== undefined && splits.includes(splitOf(r.cartridge)))
  if (pressured.length === 0) throw new DataError('--energy prior needs training rows that print a pressure in bar')
  const named = namedPriors(rows, records)
  const { velocitySigma, exponent, threads } = options
  const at = {
    rows,
    records,
    model,
    options: { velocitySigma, exponent, splits, threads },
    named,
    pressured,
  }
  const runs = levelRuns(at)
  const { objective, rows: pressureRows } = objectiveOf(runs, pressured)
  const index = leastIndex(objective)
  const chosen = index === undefined ? undefined : runs[index]
  if (!chosen) throw new Error('a factor that takes part has no objective')
  const took = (kind: PriorKind) => named.filter((n) => n.prior.prior === kind).length
  return {
    powders: priorFitValues(chosen, named),
    notFitted: chosen.fit.notFitted,
    ...(chosen.fit.exponent && { exponent: chosen.fit.exponent }),
    priorLines: named.map(priorLine),
    energy: {
      factor: chosen.level,
      grid: levels,
      objective,
      pressureRows,
      priors: { own: took('own'), byBase: took('base'), pooled: took('pooled') },
    },
  }
}

/** `records` with each fitted burn coefficient (and exponent or energy) laid over its powder and without the interior parameters of a powder not fitted, whose rows then count as `noPowderModel`. */
export function withFit(
  records: Records,
  fit: {
    powders: Record<
      string,
      {
        vivacity: { value: number }
        pressureExponent?: number | undefined
        energy?: { value: number } | undefined
        burnForm?: NonNullable<Powder['interior']>['burnForm'] | undefined
      }
    >
    notFitted: Record<string, NotFitted>
  },
): Records {
  const powders = new Map(records.powders)
  for (const [id, fitted] of Object.entries(fit.powders)) {
    const powder = records.powders.get(id)
    if (powder?.interior)
      powders.set(id, {
        ...powder,
        interior: {
          ...powder.interior,
          vivacity: { ...powder.interior.vivacity, value: fitted.vivacity.value },
          ...(fitted.pressureExponent !== undefined && {
            pressureExponent: fitted.pressureExponent,
          }),
          ...(fitted.energy && {
            energy: { ...powder.interior.energy, value: fitted.energy.value },
          }),
          ...(fitted.burnForm && { burnForm: fitted.burnForm }),
        },
      })
  }
  for (const id of Object.keys(fit.notFitted)) {
    const powder = records.powders.get(id)
    if (powder) {
      const { interior: _, ...plain } = powder
      powders.set(id, plain)
    }
  }
  return { ...records, powders }
}

/** `records` with the burn coefficients fitted under `model` to the training rows of `rows`; a powder `held` names that the fit has no value for counts as not fitted, so record values never stand in. */
export function fittedOn(
  rows: readonly Row[],
  records: Records,
  model: InteriorModel,
  { velocitySigma, held = [] }: { velocitySigma: number; held?: readonly Row[] | undefined },
) {
  const fit = fitPowders(rows, withoutEstimates(records), model, { velocitySigma })
  const unnamed = held.flatMap((r) => (Object.hasOwn(fit.powders, r.powder) ? [] : [r.powder]))
  const notFitted = {
    ...Object.fromEntries(unnamed.map((id) => [id, 'noUsableRow' as const])),
    ...fit.notFitted,
  }
  return withFit(records, { powders: fit.powders, notFitted })
}
