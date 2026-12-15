import { compareKeys } from '@rangefoundry/schema'
import { nth, seededUniforms } from '@rangefoundry/statistics'
import { DataError, Refusal } from './errors.ts'
import { type InteriorModel, outcomes, startCellOfRow } from './evaluate.ts'
import { fitPowders, type PowdersFit, withFit } from './fit.ts'
import { isUsed, signedVelocityError } from './metrics.ts'
import { type Records, withoutEstimates } from './records.ts'
import { type RefitConstants, type StartCell, startCells, todayStartPressure } from './refit-constants.ts'
import type { Row } from './rows.ts'
import { splitOf } from './split.ts'
import { percentile } from './stats.ts'

/** The velocity sigma of the powder step, that of `fit` by default. */
export const refitVelocitySigma = 0.03

/** The pressure sigma of the powder step, a fraction of the printed pressure, as `fit --pressure-sigma 0.1`. */
export const refitPressureSigma = 0.1

/** Most constant steps before the final powder step: the first over the whole grid, each later one within a step of the last, until the constants repeat. */
const rounds = 8

/** Resamples of the cartridge bootstrap of a start-pressure value. */
const resamples = 200

/** A grid axis: its values and the stride of the coarse pass, whose best value the fine pass searches around. */
interface Axis {
  values: readonly number[]
  stride: number
}

const steps = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, k) => from + k)

/** Friction stress, bar: 0 to 1.0 MPa in steps of 0.1 MPa. */
const stressAxis: Axis = { values: steps(0, 10), stride: 2 }

/** Oversize coefficient, per percent: 0 to 3 in steps of 0.5. */
const oversizeAxis: Axis = { values: steps(0, 6).map((k) => k / 2), stride: 2 }

/** Start pressure, MPa: 10 to 70 in steps of 1. */
const startAxis: Axis = { values: steps(10, 70), stride: 5 }

/** The params line of a refit's model version. */
export const refitParams = (seed: number) =>
  `refit profile velocity-sigma ${refitVelocitySigma} pressure-sigma ${refitPressureSigma} energy family rounds ${rounds} resamples ${resamples} seed ${seed}`

/** Per row its absolute relative velocity error, undefined where the model gave none. */
type Errors = readonly (number | undefined)[]

/** The absolute relative velocity error of each of the training `rows` under `records`, undefined for a row not used. */
const errorsAt = (rows: readonly Row[], records: Records, model: InteriorModel): Errors =>
  outcomes(rows, records, model, ['training']).map((o) => (isUsed(o) ? Math.abs(signedVelocityError(o)) : undefined))

/** A searched grid point: its index per axis, the row errors there and what it was evaluated with. */
interface Point<T> {
  at: readonly number[]
  errors: Errors
  fit: T
}

/** Grid points in the order of their indices, the first axis first. */
function byIndex(a: readonly number[], b: readonly number[]) {
  const d = a.findIndex((k, i) => k !== b[i])
  return d < 0 ? 0 : nth(a, d) - nth(b, d)
}

/** The point of least median error over the rows of `indices` used at every point (`common`), a tie to the least `distance` from today's value, then to the smaller values; null without a point or such a row. */
function choose<T>(
  points: readonly Point<T>[],
  indices: readonly number[],
  distance: (at: readonly number[]) => number,
) {
  const common = indices.filter((i) => points.every((p) => p.errors[i] !== undefined))
  if (points.length === 0 || common.length === 0) return null
  const ranked = points
    .map((p) => ({
      p,
      loss:
        percentile(
          common.map((i) => p.errors[i] ?? 0),
          0.5,
        ) ?? 0,
    }))
    .toSorted((a, b) => a.loss - b.loss || distance(a.p.at) - distance(b.p.at) || byIndex(a.p.at, b.p.at))
  const { p, loss } = nth(ranked, 0)
  return { point: p, loss, common }
}

const product = (lists: readonly (readonly number[])[]): number[][] =>
  lists.reduce<number[][]>((acc, list) => acc.flatMap((head) => list.map((k) => [...head, k])), [[]])

/** The grid indices of an axis's coarse pass: every stride-th and the last. */
const coarseOf = ({ values, stride }: Axis) => [
  ...new Set([...values.keys()].filter((k) => k % stride === 0).concat(values.length - 1)),
]

/** The grid indices less than a stride from `k`. */
const nearOf = ({ values, stride }: Axis, k: number) => [...values.keys()].filter((j) => Math.abs(j - k) < stride)

/** Distance in grid steps of the point `at` from `today`, summed over the axes. */
const stepsFrom = (axes: readonly Axis[], today: readonly number[]) => (at: readonly number[]) =>
  axes.reduce((sum, { values }, d) => {
    const step = nth(values, 1) - nth(values, 0)
    return sum + Math.abs(nth(values, nth(at, d)) - nth(today, d)) / step
  }, 0)

/** The grid indices of an axis within one step of `k`. */
const besideOf = ({ values }: Axis, k: number) => [k - 1, k, k + 1].filter((j) => j >= 0 && j < values.length)

/** The axes of a search and today's value on each, which a tie goes nearer to. */
interface Grid {
  axes: readonly Axis[]
  today: readonly number[]
}

/** How {@link profile} searches: the coarse pass then the fine one, the coarse pass alone, or the points within one step of `around`. */
type Pass = 'fine' | 'coarse' | { around: readonly number[] }

/** The profile search of a grid: `evaluate` at every point of the pass, and the choice over all points evaluated, a point it gives null for left out; null without a row of `indices` used at every point of the first pass. */
function profile<T>(
  { axes, today }: Grid,
  indices: readonly number[],
  evaluate: (values: readonly number[]) => { errors: Errors; fit: T } | null,
  pass: Pass = 'fine',
) {
  // shortcut: a coarse pass then a fine one finds the least loss only where it lies near the best coarse point; search the full grid where the loss has several minima
  const points = new Map<string, Point<T>>()
  const run = (list: readonly (readonly number[])[]) => {
    for (const at of list.filter((a) => !points.has(a.join()))) {
      const point = evaluate(at.map((k, d) => nth(nth(axes, d).values, k)))
      if (point) points.set(at.join(), { at, ...point })
    }
  }
  const distance = stepsFrom(axes, today)
  run(
    product(typeof pass === 'object' ? axes.map((axis, d) => besideOf(axis, nth(pass.around, d))) : axes.map(coarseOf)),
  )
  const coarse = choose([...points.values()], indices, distance)
  if (!coarse) return null
  if (pass === 'fine') run(product(axes.map((axis, d) => nearOf(axis, nth(coarse.point.at, d)))))
  const all = [...points.values()]
  const chosen = choose(all, indices, distance)
  return chosen && { points: all, chosen, distance }
}

/** `lower` or `upper` for a value at that end of its axis. */
function boundOf({ values }: Axis, value: number) {
  if (value === nth(values, 0)) return { bound: 'lower' as const }
  if (value === nth(values, values.length - 1)) return { bound: 'upper' as const }
  return {}
}

/** The friction stress and oversize the powder records the rows name share, which a refit starts from; a `DataError` where they differ and a `Refusal` where none has the resistance law. */
function todayResistance(rows: readonly Row[], records: Records) {
  const laws = [...new Set(rows.map((r) => r.powder))]
    .toSorted(compareKeys)
    .flatMap((id) => records.powders.get(id)?.interior?.resistance ?? [])
  const first = laws[0]
  if (!first) throw new Refusal('no powder the training rows name has the bore resistance law to refit')
  if (laws.some((l) => l.stress.value !== first.stress.value || l.oversize !== first.oversize))
    throw new DataError(
      'the powder records the training rows name differ in their bore resistance, so no value is shared',
    )
  return { stress: first.stress.value, oversize: first.oversize }
}

/** `evaluate`, or null where its powder fit is refused (no powder of full prior weight left at a grid value), given to `refused`, so that point leaves the search instead of ending the run. */
function unlessRefused<T>(evaluate: () => T, refused?: (error: Refusal) => void): T | null {
  try {
    return evaluate()
  } catch (error) {
    if (!(error instanceof Refusal)) throw error
    refused?.(error)
    return null
  }
}

/** What every step reads: the training rows, the records, the model and each row's start-pressure cell. */
interface Data {
  rows: readonly Row[]
  records: Records
  model: InteriorModel
  cellOf: readonly (StartCell | undefined)[]
}

const rowsOf = (data: Data, cell: StartCell) => data.rows.filter((_, i) => data.cellOf[i] === cell)

/** The start-pressure grid of `cell`. */
const startGrid = (cell: StartCell): Grid => ({ axes: [startAxis], today: [todayStartPressure(cell)] })

/** The fit of the powders of the rows (or only those of `powders`) at `constants`: `fit --energy family --pressure-sigma 0.1`, each burn coefficient started at its value of `start`. */
function powderStep(
  { rows, records, model }: Data,
  constants: RefitConstants,
  start?: { fit: PowdersFit; powders?: readonly string[] },
): PowdersFit {
  // a warm start moves only the burn coefficients, so the energy priors still center on the records
  const from = start
    ? withFit(records, {
        powders: Object.fromEntries(Object.entries(start.fit.powders).map(([id, v]) => [id, { vivacity: v.vivacity }])),
        notFitted: {},
      })
    : records
  const fit = fitPowders(rows, { ...from, constants }, model, {
    velocitySigma: refitVelocitySigma,
    pressureSigma: refitPressureSigma,
    energy: 'family',
    powders: start?.powders,
  })
  if (!start?.powders) return fit
  const kept = new Set(start.powders)
  const others = <V>(map: Record<string, V>) => Object.fromEntries(Object.entries(map).filter(([id]) => !kept.has(id)))
  return {
    ...fit,
    powders: { ...others(start.fit.powders), ...fit.powders },
    notFitted: { ...others(start.fit.notFitted), ...fit.notFitted },
  }
}

/** The errors of the rows of `cell` at its start pressure `value`, the powders of `held` and the other constants of `constants`. */
const heldErrors = (data: Data, held: Records, constants: RefitConstants, cell: StartCell) => (value: number) =>
  errorsAt(rowsOf(data, cell), { ...held, constants: { ...constants, startPressure: { [cell]: value } } }, data.model)

/** Per cell with rows, its rows and the errors at every start-pressure grid value, with the powders of `fit` held and the other constants of `constants`: the matrix of its interval. */
function heldCells(data: Data, fit: PowdersFit, constants: RefitConstants) {
  const held = withFit(data.records, fit)
  return startCells.flatMap((cell) => {
    const rows = rowsOf(data, cell)
    if (rows.length === 0) return []
    const errors = heldErrors(data, held, constants, cell)
    const points = startAxis.values.map((value, k) => ({ at: [k], errors: errors(value), fit: null }))
    const { today } = startGrid(cell)
    return [{ cell, rows, points, distance: stepsFrom([startAxis], today) }]
  })
}

type HeldCell = ReturnType<typeof heldCells>[number]

/** The start pressure each cell chooses over its rows with the powders of `fit` held, by a coarse then fine search; a cell without a row used at every value keeps its value of `current`. */
function heldStart(data: Data, fit: PowdersFit, current: RefitConstants) {
  const held = withFit(data.records, fit)
  const startPressure = { ...current.startPressure }
  for (const cell of startCells) {
    const own = rowsOf(data, cell)
    if (own.length === 0) continue
    const errors = heldErrors(data, held, current, cell)
    const search = profile(startGrid(cell), [...own.keys()], ([value = 0]) => ({ errors: errors(value), fit: null }))
    if (search) startPressure[cell] = nth(startAxis.values, nth(search.chosen.point.at, 0))
  }
  return startPressure
}

/** The grid index of `value` on `axis` in a `local` step, undefined otherwise or off the grid. */
function lastOf(axis: Axis, value: number | undefined, local: boolean) {
  const k = value === undefined ? -1 : axis.values.indexOf(value)
  return local && k >= 0 ? k : undefined
}

/** The resistance search of a constant step: the joint grid of friction stress and oversize, at each point every powder refitted (in a `local` step, the `held` fit of the step before taken instead), each start pressure chosen with those powders held, every powder refitted again and scored over all rows; with `local`, within a step of `current`, else the coarse pass, which the next step's search refines. A `Refusal` without a row used at every point. */
function resistanceStep(data: Data, current: RefitConstants, held: PowdersFit | undefined, local: boolean) {
  const today = todayResistance(data.rows, data.records)
  const last = [lastOf(stressAxis, current.stress, local), lastOf(oversizeAxis, current.oversize, local)]
  const around = last.flatMap((k) => (k === undefined ? [] : [k]))
  let refusal: Refusal | undefined
  const search = profile(
    { axes: [stressAxis, oversizeAxis], today: [today.stress, today.oversize] },
    [...data.rows.keys()],
    ([stress = 0, oversize = 0]) =>
      unlessRefused(
        () => {
          const at = { ...current, stress, oversize }
          // a later step's points lie within a step of the held fit, which proposes their start pressures
          const first = local && held ? held : powderStep(data, at, held && { fit: held })
          // the start pressures move with the resistance, which they trade against in every row
          const constants = { stress, oversize, startPressure: heldStart(data, first, at) }
          const fit = powderStep(data, constants, { fit: first })
          return {
            errors: errorsAt(data.rows, { ...withFit(data.records, fit), constants }, data.model),
            fit: { fit, constants },
          }
        },
        (error) => {
          refusal ??= error
        },
      ),
    around.length === 2 ? { around } : 'coarse',
  )
  if (!search) throw refusal ?? new Refusal('no training row is used at every friction stress and oversize of the grid')
  return search.chosen
}

/** The pass of a start-pressure search from `value`: within a step of it where the step before chose a value within a step of it, else the whole grid, coarse then fine. */
function localPass(value: number | undefined, before: number | undefined): Pass {
  const k = value === undefined ? -1 : startAxis.values.indexOf(value)
  const moved = before === undefined || value === undefined || Math.abs(value - before) > 1
  return k < 0 || moved ? 'fine' : { around: [k] }
}

/** The start-pressure search of a constant step: per cell with rows, its grid with the powders of its rows refitted at each value from `fit` and scored over its rows ({@link localPass} of its value in `constants` and in `last`, the constants of the step before in a later step). */
function cellStep(data: Data, constants: RefitConstants, fit: PowdersFit, last: RefitConstants | undefined) {
  const chosen = structuredClone(constants)
  let held = fit
  const cells = new Map<StartCell, { rows: number; cartridges: number; loss: number }>()
  for (const cell of startCells) {
    const own = rowsOf(data, cell)
    if (own.length === 0) continue
    const powders = [...new Set(own.map((r) => r.powder))].toSorted(compareKeys)
    const base = held
    const search = profile(
      startGrid(cell),
      [...own.keys()],
      ([value = 0]) =>
        unlessRefused(() => {
          const at = { ...chosen, startPressure: { ...chosen.startPressure, [cell]: value } }
          const refitted = powderStep(data, at, { fit: base, powders })
          return {
            errors: errorsAt(own, { ...withFit(data.records, refitted), constants: at }, data.model),
            fit: refitted,
          }
        }),
      localPass(chosen.startPressure[cell], last?.startPressure[cell]),
    )
    if (!search) {
      delete chosen.startPressure[cell]
      continue
    }
    const { common, loss } = search.chosen
    const cartridges = new Set(common.map((i) => nth(own, i).cartridge)).size
    cells.set(cell, { rows: common.length, cartridges, loss })
    chosen.startPressure[cell] = nth(startAxis.values, nth(search.chosen.point.at, 0))
    held = search.chosen.point.fit
  }
  return { constants: chosen, cells, fit: held }
}

/** A constant step, profiled: {@link resistanceStep}, then {@link cellStep} at the chosen resistance. */
function constantStep(data: Data, current: RefitConstants, held: PowdersFit | undefined, local: boolean) {
  const resistance = resistanceStep(data, current, held, local)
  const { constants, fit } = resistance.point.fit
  return { resistance, ...cellStep(data, constants, fit, local ? current : undefined) }
}

/** The 95 % interval of a cell's start pressure, MPa: the value chosen on each of {@link resamples} resamples, with replacement, of its cartridges with a row used at every value, drawn by `uniform`, with the powders held; null without a resample that chose one. */
function intervalOf({ rows, points, distance }: HeldCell, uniform: () => number): [number, number] | null {
  const byCartridge = new Map<string, number[]>()
  for (const [i, r] of rows.entries())
    if (points.every((p) => p.errors[i] !== undefined))
      byCartridge.set(r.cartridge, [...(byCartridge.get(r.cartridge) ?? []), i])
  const groups = [...byCartridge].toSorted(([a], [b]) => compareKeys(a, b)).map(([, indices]) => indices)
  const chosen: number[] = []
  for (let b = 0; b < resamples; b++) {
    const indices = groups.flatMap(() => nth(groups, Math.floor(uniform() * groups.length)))
    const c = choose(points, indices, distance)
    if (c) chosen.push(nth(startAxis.values, nth(c.point.at, 0)))
  }
  if (chosen.length === 0) return null
  return [percentile(chosen, 0.025) ?? 0, percentile(chosen, 0.975) ?? 0]
}

/** Per cell the last step chose a value for: the value, today's, its bootstrap interval with the powders of `fit` held, seeded by `seed`, its rows, cartridges and loss, and a bound. */
function startPressureReport(data: Data, step: ReturnType<typeof constantStep>, fit: PowdersFit, seed: number) {
  const uniform = seededUniforms(seed)
  const { constants } = step
  return Object.fromEntries(
    heldCells(data, fit, constants).flatMap((held) => {
      const search = step.cells.get(held.cell)
      const value = constants.startPressure[held.cell]
      if (!search || value === undefined) return []
      const entry = {
        value,
        today: todayStartPressure(held.cell),
        interval: intervalOf(held, uniform),
        ...search,
        ...boundOf(startAxis, value),
      }
      return [[held.cell, entry]]
    }),
  )
}

/** The refit of the bore resistance, the start pressure per cell and each powder's burn coefficient and energy on the training rows of `rows` only: from today's values, profiled constant steps until the constants repeat (at most {@link rounds}), then a final powder step from the record values at the chosen constants; each start-pressure value with its cartridge bootstrap interval, seeded by `seed`. */
export function refitConstants(rows: readonly Row[], records: Records, model: InteriorModel, seed: number) {
  const training = rows.filter((r) => splitOf(r.cartridge) === 'training')
  // a fit on estimated capacities would move the values of every row of the powder
  const measured = withoutEstimates(records)
  const data: Data = {
    rows: training,
    records: measured,
    model,
    cellOf: training.map((r) => startCellOfRow(r, measured)),
  }
  const today = todayResistance(training, measured)
  let step = constantStep(data, { ...today, startPressure: {} }, undefined, false)
  let round = 1
  let converged = false
  while (!converged && round < rounds) {
    const next = constantStep(data, step.constants, step.fit, true)
    converged = JSON.stringify(next.constants) === JSON.stringify(step.constants)
    step = next
    round++
  }
  const { constants } = step
  // every powder the rows name, so one without a training row is listed as not fitted, as `fit` lists it
  const fit = powderStep({ ...data, rows }, constants)
  return {
    constants,
    report: {
      rounds: { run: round, converged },
      resistance: {
        stress: { value: constants.stress, today: today.stress, ...boundOf(stressAxis, constants.stress) },
        oversize: { value: constants.oversize, today: today.oversize, ...boundOf(oversizeAxis, constants.oversize) },
        loss: step.resistance.loss,
        rows: step.resistance.common.length,
      },
      startPressure: startPressureReport(data, step, fit, seed),
    },
    fit,
  }
}

/** The constants a refit result's `constants` lays over the records. */
export const constantsOf = (report: {
  resistance: { stress: { value: number }; oversize: { value: number } }
  startPressure: Partial<Record<StartCell, { value: number }>>
}): RefitConstants => ({
  stress: report.resistance.stress.value,
  oversize: report.resistance.oversize.value,
  startPressure: Object.fromEntries(Object.entries(report.startPressure).map(([cell, entry]) => [cell, entry.value])),
})
