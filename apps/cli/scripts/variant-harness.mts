// The variant harness of apps/docs/docs/models/validation.md; it prints and logs aggregates only
import { createHash } from 'node:crypto'
import { closeSync, existsSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { availableParallelism, hostname } from 'node:os'
import { basename, dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { energyAtTemperature, interior, powderConfidenceRules } from '@rangefoundry/ballistics'
import { compareKeys } from '@rangefoundry/schema'
import { nth } from '@rangefoundry/statistics'
import { fewestRows, groupsOf, keepsElasticity, lowersVelocity, pairOutcomes } from '../src/before-after.ts'
import { estimatedNotUsed } from '../src/commands.ts'
import { DataError, ExpectedError, NoInputError, Refusal } from '../src/errors.ts'
import { type InteriorModel, type Outcome, outcomes, predict } from '../src/evaluate.ts'
import { fittedOn } from '../src/fit.ts'
import type { FreeRun } from '../src/free-run.ts'
import {
  elasticityVelocityRows,
  groupBySourceClass,
  halfWidthOf,
  isUsed,
  metricsOf,
  pressureBoundsOf,
} from '../src/metrics.ts'
import { builtInName, loadModel, moduleFiles } from '../src/model.ts'
import { loadRecords, type Records } from '../src/records.ts'
import type { Metrics } from '../src/result.ts'
import { type Row, readRows, type SourceClass, sourceClasses, sourceClassOf } from '../src/rows.ts'
import { powderHalfOf, type Split, splitOf } from '../src/split.ts'
import { percentile } from '../src/stats.ts'
import { systemErrorCode } from '../src/system-error.ts'
import { leaveOneSourceOut, type SubsetScorer } from '../src/validation-splits.ts'

/** A variant of one part of the interior model, as a harness module exports it under the name `variant`. */
export interface Variant {
  /** The part of the model it replaces, such as `free-run`. */
  part: string
  /** Its fixed parameters, for the log. */
  parameters: Readonly<Record<string, number>>
  /** A term per cartridge: the cartridge split cannot hold it out, so its validation step runs on the powder split. */
  perCartridge?: boolean
  /** The model the powder fit runs. */
  interior: InteriorModel
  /** A free run laid over each load the variant runs, as `Records.freeRun`. */
  freeRun?: FreeRun
  /** After the powder fit of a fold: the model of the fold, fitted to the used outcomes of its own fit rows under the fitted records, and numbers for the log that name no cartridge. */
  fit?: (
    kept: readonly Outcome[],
    records: Records,
  ) => { interior: InteriorModel; summary: Record<string, number | null> }
}

/** The velocity sigma of `verify --params fit-on-training` by default. */
const velocitySigma = 0.03

/** Relative slack of the energy balance and of a falling velocity: the integrator's tolerance is 1e-9. */
const tolerance = 1e-6

/** The classes a gain has to hold on (`validation.md`, Decisions). */
const gainClasses: readonly SourceClass[] = ['maker-tested', 'independent']

/** The charge of the probe of each scored row over the row's own: a step of a load ladder. */
const chargeStep = 1.02

/** The physical checks, each counted over the valid runs of the scored rows. */
const checks = ['energyBalance', 'negativePressure', 'velocityFallsWithCharge'] as const

type Tally = Record<(typeof checks)[number], number> & { runs: number }

const newTally = (): Tally => ({ runs: 0, energyBalance: 0, negativePressure: 0, velocityFallsWithCharge: 0 })

/** `model` counting into `tally` each valid run whose energy terms do not add up to m_c Q z or whose translation energy is not m_p v^2 / 2, and each with a negative pressure. */
export function checked(model: InteriorModel, tally: Tally): InteriorModel {
  return (load, options) => {
    const r = model(load, options)
    if (!r.valid) return r
    tally.runs++
    const e = r.energy
    const sum = e.gas + e.translation + e.rotation + e.gasKinetic + e.resistance + e.heat + e.leakage
    const released = load.charge * energyAtTemperature(load) * r.muzzleBurntFraction
    const kinetic = 0.5 * load.bullet.mass * r.muzzleVelocity ** 2
    if (!(Math.abs(sum - released) <= tolerance * released && Math.abs(e.translation - kinetic) <= tolerance * kinetic))
      tally.energyBalance++
    if (
      !(r.peakBreechPressure >= 0) ||
      r.points.some((p) => !(p.meanPressure >= 0 && p.basePressure >= 0 && p.breechPressure >= 0))
    )
      tally.negativePressure++
    return r
  }
}

type Used = Outcome & { prediction: { velocity: number; pressure: number } }

/** The steps of the used `scored` rows of one ladder (cartridge, bullet, printed bullet of a stand-in, powder, table, barrel, COAL, temperature) whose model velocity falls from a charge to the next larger one, each as the ladder and its two charges; they name rows, so they stay out of the log. */
export function fallingSteps(scored: readonly Outcome[]) {
  const ladders = new Map<string, Used[]>()
  for (const o of scored.filter(isUsed)) {
    const r = o.row
    const key = JSON.stringify([
      r.cartridge,
      r.bullet,
      r.bulletMass === undefined ? null : r.printedBullet,
      r.powder,
      r.table,
      r.barrel,
      r.coal,
      r.temperature,
    ])
    ladders.set(key, [...(ladders.get(key) ?? []), o])
  }
  const falls: string[] = []
  for (const [key, ladder] of ladders) {
    const sorted = ladder.toSorted((a, b) => a.row.charge - b.row.charge)
    for (let i = 1; i < sorted.length; i++) {
      const [a, b] = [nth(sorted, i - 1), nth(sorted, i)]
      if (b.row.charge > a.row.charge && b.prediction.velocity < a.prediction.velocity * (1 - tolerance))
        falls.push(JSON.stringify([key, a.row.charge, b.row.charge]))
    }
  }
  return falls
}

/** The charge probe of a used row by the row's index: its velocity not below the row's own, below it, or refused. */
type Probe = readonly [index: number, outcome: 'ran' | 'falls' | 'refused']

/** The probe of each used row of `scored` at {@link chargeStep} times its charge under `model` and `records`. */
export function chargeProbes(scored: readonly Outcome[], records: Records, model: InteriorModel): Probe[] {
  return scored.filter(isUsed).map((o) => {
    const p = predict({ ...o.row, charge: o.row.charge * chargeStep }, records, model)
    if (!('velocity' in p)) return [o.index, 'refused']
    return [o.index, p.velocity < o.prediction.velocity * (1 - tolerance) ? 'falls' : 'ran']
  })
}

/** Whether a probe of `run` falls, or `run` refuses the probe of a row whose probe `base` runs. */
function probesFail(run: readonly Probe[], base: readonly Probe[] = []) {
  const ran = new Set(base.flatMap(([i, r]) => (r === 'refused' ? [] : [i])))
  return run.some(([i, r]) => r === 'falls' || (r === 'refused' && ran.has(i)))
}

/** What a run of one variant gives: its scored rows, the check counts, the falling steps, the charge probes, the folds and the numbers of its own fits. */
export interface Scored {
  scored: Outcome[]
  tally: Tally
  falls: string[]
  probes: Probe[]
  sources: number
  omitted: { sources: number; rows: number } | null
  fits: Record<string, number | null>[]
}

/** `records` with the burn coefficients fitted under `variant` to `kept`, a powder of `unfitted` the fit has no value for not fitted, so record values never stand in; null where the fit refuses. */
function fitFold(variant: Variant, records: Records, kept: readonly Row[], unfitted: readonly Row[]) {
  try {
    return fittedOn(kept, records, variant.interior, { velocitySigma, held: unfitted })
  } catch (error) {
    if (error instanceof Refusal || error instanceof DataError) return null
    throw error
  }
}

/** `records` fitted under `variant` to `kept`, the variant's own terms to `own` (default `kept`), and the held rows scored under the model of the fold with the checks and charge probes, each with its index among all rows. */
function scoreFold(
  variant: Variant,
  records: Records,
  part: {
    kept: readonly Row[]
    own?: readonly Row[]
    held: readonly Row[]
    heldIndex: readonly number[]
    split: Split
  },
  run: Pick<Scored, 'tally' | 'fits' | 'probes'>,
) {
  const fitted = fitFold(variant, records, part.kept, [...part.held, ...(part.own ?? [])])
  if (!fitted) return null
  const keptOut = estimatedNotUsed(outcomes(part.kept, fitted, variant.interior, ['training']))
  if (!keptOut.some(isUsed)) return null
  const ownOut = part.own ? estimatedNotUsed(outcomes(part.own, fitted, variant.interior, [part.split])) : keptOut
  const fold = variant.fit?.(ownOut.filter(isUsed), fitted)
  if (fold) run.fits.push(fold.summary)
  const foldModel = fold?.interior ?? variant.interior
  const model = checked(foldModel, run.tally)
  const heldOut = estimatedNotUsed(outcomes(part.held, fitted, model, [part.split])).map((o) => ({
    ...o,
    index: nth(part.heldIndex, o.index),
  }))
  const probes = chargeProbes(heldOut, fitted, foldModel)
  run.probes.push(...probes)
  run.tally.velocityFallsWithCharge += probes.filter(([, r]) => r === 'falls').length
  return { keptOut, heldOut }
}

/** The training `rows` scored under `variant` by leave-one-source-out: each source (`table` label; the rows without one form one source, as for the pressure bound) held out in turn and scored with the burn coefficients and the variant's own terms fitted to the training rows of the other sources. */
export function searchRun(variant: Variant, rows: readonly Row[], records: Records): Scored {
  const training = rows.flatMap((r) => (splitOf(r.cartridge) === 'training' ? [{ ...r, table: r.table ?? '' }] : []))
  const run = { tally: newTally(), fits: [] as Scored['fits'], probes: [] as Probe[] }
  const scored: Outcome[] = []
  const skeleton = estimatedNotUsed(outcomes(training, records, variant.interior, ['training']))
  const scorer: SubsetScorer = (kept, held) => {
    if (kept.length === 0 || held.length === 0) return null
    const fold = scoreFold(
      variant,
      records,
      {
        kept: kept.map((o) => nth(training, o.index)),
        held: held.map((o) => nth(training, o.index)),
        heldIndex: held.map((o) => o.index),
        split: 'training',
      },
      run,
    )
    if (!fold) return null
    scored.push(...fold.heldOut)
    return { interval: { basis: 'training', ...halfWidthOf(fold.keptOut) }, scored: fold.heldOut }
  }
  const folds = leaveOneSourceOut(skeleton, skeleton, scorer)
  const falls = fallingSteps(scored)
  run.tally.velocityFallsWithCharge += falls.length
  return { scored, ...run, falls, sources: folds?.sources ?? 0, omitted: folds?.omitted ?? null }
}

/** The validation rows of `rows` scored under `variant` with the burn coefficients fitted to all training rows, as `verify --params fit-on-training`; on the `powderSplit` only the rows of `held` powders are scored and the variant's own terms are fitted to those of `fit` powders. Each scored row has its index among all validation rows; test rows are never read. */
export function validationRun(variant: Variant, rows: readonly Row[], records: Records, powderSplit: boolean): Scored {
  const kept = rows.filter((r) => splitOf(r.cartridge) === 'training')
  const validation = rows.filter((r) => splitOf(r.cartridge) === 'validation')
  const indexed = validation.map((row, index) => ({ row, index }))
  const held = powderSplit ? indexed.filter(({ row }) => powderHalfOf(row.powder) === 'held') : indexed
  const own = powderSplit ? validation.filter((r) => powderHalfOf(r.powder) === 'fit') : undefined
  const run = { tally: newTally(), fits: [] as Scored['fits'], probes: [] as Probe[] }
  const part = {
    kept,
    ...(own && { own }),
    held: held.map((h) => h.row),
    heldIndex: held.map((h) => h.index),
    split: 'validation' as const,
  }
  const scored = scoreFold(variant, records, part, run)?.heldOut ?? []
  const falls = fallingSteps(scored)
  run.tally.velocityFallsWithCharge += falls.length
  return { scored, ...run, falls, sources: 0, omitted: null }
}

/** The used rows, and the median and P90 of the velocity and the pressure error and the charge elasticity ratio of the velocity, each null on fewer than {@link fewestRows} contributing rows, so that no number stands for a row. */
function scoresOf(m: Metrics, elasticityRows: number) {
  const enough = m.rows.used >= fewestRows
  const p = m.pressure && m.pressure.rows >= fewestRows ? m.pressure : null
  return {
    rows: m.rows.used,
    velocity: enough && m.velocity ? { median: m.velocity.median, p90: m.velocity.p90 } : null,
    pressure: p && { median: p.median, p90: p.p90, rows: p.rows },
    elasticityRatio: elasticityRows >= fewestRows ? (m.elasticity?.velocity?.ratio ?? null) : null,
  }
}

/** The source classes of `scored` with at least {@link fewestRows} used rows and their metrics; a smaller group is not logged. */
function classesOf(scored: readonly Outcome[]) {
  const groups = groupBySourceClass(scored, null)
  return sourceClasses.flatMap((c) => {
    const m = groups[c]
    return m && m.rows.used >= fewestRows
      ? [[c, m, elasticityVelocityRows(scored.filter((o) => sourceClassOf(o.row) === c))] as const]
      : []
  })
}

/** All rows and per source class of at least {@link fewestRows} used rows. */
export const grouped = (scored: readonly Outcome[]) => ({
  overall: scoresOf(metricsOf(scored, null), elasticityVelocityRows(scored)),
  bySourceClass: Object.fromEntries(classesOf(scored).map(([c, m, eRows]) => [c, scoresOf(m, eRows)])),
})

/** `o` as a row its side refused. */
const refused = (o: Outcome): Outcome => ({ ...o, prediction: { reason: 'modelRefused' } })

/** `base` and `candidate` paired by row index, a row one side has no outcome for counted as refused by that side. */
function paired(base: readonly Outcome[], candidate: readonly Outcome[]) {
  const [b, c] = [new Map(base.map((o) => [o.index, o])), new Map(candidate.map((o) => [o.index, o]))]
  const indices = [...new Set([...b.keys(), ...c.keys()])].toSorted((x, y) => x - y)
  const pairs = indices.map((i) => {
    const ob = b.get(i)
    const oc =
      c.get(i) ??
      refused(
        nth(
          [ob].filter((o) => o !== undefined),
          0,
        ),
      )
    return [ob ?? refused(oc), oc] as const
  })
  return pairOutcomes(
    pairs.map((p) => p[0]),
    pairs.map((p) => p[1]),
  )
}

/** `pressure` where the pressure median or P90 of all rows is above the baseline's, `pressureBound` where the one-sided 90 % pressure bound is; each clause is not applied where either side has no number. */
function pressureReasons(
  { before, after }: ReturnType<typeof groupsOf>['all'],
  bound: { before: number | null; after: number | null },
) {
  const [b, a] = [before.pressure, after.pressure]
  return [
    ...(b && a && (a.median > b.median || a.p90 > b.p90) ? ['pressure'] : []),
    ...(bound.before !== null && bound.after !== null && bound.after > bound.before ? ['pressureBound'] : []),
  ]
}

/** The change of `candidate` against `base` (`groupsOf` of the validation page's before and after, on the rows both used, with the one-sided 90 % pressure bound of all rows of each side) and the reasons it is no gain: the adoption rule on each of {@link gainClasses} with numbers, the elasticity rule on all rows, a pressure median or P90 of all rows above the baseline's, a pressure bound above the baseline's, and a row the candidate alone refuses. `strict` (validation) needs both classes; the search notes a class without numbers as not judged and needs one. */
export function compared(base: readonly Outcome[], candidate: readonly Outcome[], strict: boolean) {
  const pairs = paired(base, candidate)
  const bound = (side: 'before' | 'after') => pressureBoundsOf(pairs.map((p) => p[side])).overall?.upper ?? null
  const pressureBound = { before: bound('before'), after: bound('after') }
  const change = { ...groupsOf(pairs), pressureBound }
  const decided = gainClasses.map((cls) => {
    const g = change.bySourceClass[cls]
    return { cls, gain: lowersVelocity(g?.before.velocity, g?.after.velocity) }
  })
  const unjudged = decided.flatMap((d) => (d.gain === null ? [d.cls] : []))
  const { before, after } = change.all
  const reasons = [
    ...decided.flatMap((d) => (d.gain === false ? [`noGain:${d.cls}`] : [])),
    ...(strict || unjudged.length === gainClasses.length ? unjudged.map((cls) => `tooFewRows:${cls}`) : []),
    ...(keepsElasticity(before.elasticity, after.elasticity) ? [] : ['elasticity']),
    ...pressureReasons(change.all, pressureBound),
    ...(change.all.refusedByOneOnly.after > 0 ? ['refusesRows'] : []),
  ]
  return { change, reasons, notes: strict ? [] : unjudged.map((cls) => `notJudged:${cls}`) }
}

type Checked = Pick<Scored, 'tally' | 'falls' | 'probes'>

/** The checks `run` fails: more energy or pressure failures than `base`, a falling step the unchanged model does not have on the same rows, or a charge probe that falls, even where the baseline's does, or is refused where the baseline's runs ({@link probesFail}). */
export function failedChecks(run: Checked, base?: Checked) {
  const baseFalls = new Set(base?.falls)
  return checks.filter((c) =>
    c === 'velocityFallsWithCharge'
      ? run.falls.some((f) => !baseFalls.has(f)) || probesFail(run.probes, base?.probes)
      : run.tally[c] > (base?.tally[c] ?? 0),
  )
}

/** Half the last digit of the pressure label, which is printed to 0.1 %. */
const labelRounding = 0.0005

/** Whether the pressure label of #155, the held-out pressure P90 of all rows, covers the pressure P90 of all `scored` rows with at least {@link fewestRows} pressure rows. */
export function pressureCovered(scored: readonly Outcome[]) {
  const m = metricsOf(scored, null).pressure
  return Boolean(m && m.rows >= fewestRows && m.p90 <= powderConfidenceRules.pressureModelError + labelRounding)
}

/** Summary of the fits of a variant's own terms over its folds: per number the median, least and largest. */
function fitsSummary(fits: readonly Record<string, number | null>[]) {
  if (fits.length === 0) return null
  const keys = [...new Set(fits.flatMap((f) => Object.keys(f)))].toSorted(compareKeys)
  return Object.fromEntries(
    keys.map((k) => {
      const values = fits.flatMap((f) => (typeof f[k] === 'number' ? [f[k]] : []))
      return [
        k,
        values.length === 0
          ? null
          : { median: percentile(values, 0.5), min: Math.min(...values), max: Math.max(...values) },
      ]
    }),
  )
}

/** The core model, the baseline every variant is compared with. */
export const baseline: Variant = { part: 'baseline', parameters: {}, interior }

/** Whether `v` has the shape of a {@link Variant}, its parameters numbers only; the module's author keeps names out of its part, parameter keys and fit summary, which the log prints. */
const isVariant = (v: Partial<Variant> | undefined): v is Variant =>
  typeof v?.part === 'string' &&
  typeof v.interior === 'function' &&
  (v.fit === undefined || typeof v.fit === 'function') &&
  (v.freeRun === undefined || typeof v.freeRun === 'function') &&
  typeof v.parameters === 'object' &&
  v.parameters !== null &&
  Object.values(v.parameters).every(Number.isFinite)

/** The variant a module path exports, `baseline` for `m3`; a `NoInputError` for a path that is no file and a `DataError` for a module that cannot be loaded or exports no variant. */
export async function loadVariant(spec: string): Promise<Variant> {
  if (spec === 'm3') return baseline
  if (!existsSync(spec)) throw new NoInputError(`no module at ${basename(spec)}`)
  let loaded: { variant?: Partial<Variant> }
  try {
    loaded = await import(pathToFileURL(resolve(spec)).href)
  } catch (error) {
    const cause = String(error instanceof Error ? error.message : error).split('\n')[0]
    throw new DataError(`the module ${basename(spec)} cannot be loaded: ${cause}`)
  }
  if (!isVariant(loaded.variant)) throw new DataError(`the module ${basename(spec)} exports no variant`)
  return loaded.variant
}

/** The id of a variant: the SHA-256 of the core model's files, its module and the files the module imports by a relative path, and its parameters; `m3` for the baseline. */
export async function variantId(spec: string, variant: Variant) {
  if (spec === 'm3') return 'm3'
  const hash = createHash('sha256')
  for (const { label, path } of [...(await loadModel(builtInName)).files, ...moduleFiles(spec)])
    hash.update(`${label}\n`).update(readFileSync(path))
  return hash.update(JSON.stringify(variant.parameters)).digest('hex')
}

/** One entry of the search log: it names no row, source, cartridge or powder. */
export interface LogEntry {
  id: string
  module: string
  part: string | null
  parameters: Readonly<Record<string, number>> | null
  stage: 'search' | 'validation'
  outcome: 'baseline' | 'kept' | 'dropped' | 'failed' | 'started' | 'accepted' | 'rejected'
  reasons: string[]
  /** Classes the search could not judge for too few rows; the validation step needs them. */
  notes?: string[]
  scores?: ReturnType<typeof grouped>
  change?: ReturnType<typeof compared>['change']
  /** Validation: whether the label covers the baseline's pressure error on the same rows. */
  baselinePressureCovered?: boolean
  checks?: Tally
  sources?: number
  omitted?: { sources: number; rows: number } | null
  fits?: ReturnType<typeof fitsSummary>
  pressureCovered?: boolean
}

/** The search log: every variant, its scores and why it was kept or dropped. */
export interface SearchLog {
  notice: 'simulation, not load data'
  entries: LogEntry[]
}

/** The search log at `path`, empty where there is no file; a `DataError` for a file that is no search log. */
export function readLog(path: string): SearchLog {
  if (!existsSync(path)) return { notice: 'simulation, not load data', entries: [] }
  let log: Partial<SearchLog> | null
  try {
    log = JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    log = null
  }
  const entries: unknown = log?.entries
  if (!Array.isArray(entries) || !entries.every(isEntry)) throw new DataError(`${basename(path)} is no search log`)
  return { notice: 'simulation, not load data', entries }
}

/** Whether `e` has the fields the once-per-finalist rule reads. */
const isEntry = (e: unknown): e is LogEntry =>
  typeof e === 'object' && e !== null && ['id', 'stage', 'outcome'].every((k) => typeof Reflect.get(e, k) === 'string')

/** `log` written to `path` through a unique file beside it, so a crash never leaves half a log. */
function writeLog(path: string, log: SearchLog) {
  const part = `${path}.${process.pid}.${Date.now()}.part`
  writeFileSync(part, `${JSON.stringify(log, null, 2)}\n`)
  renameSync(part, path)
}

/** The owner a lockfile names: this host and process. */
const lockOwner = JSON.stringify({ host: hostname(), pid: process.pid })

/** Whether the lockfile at `path` names a process of this host that no longer runs; one of another host, or one that cannot be read, counts as held. */
function ownerGone(path: string) {
  let owner: { host?: unknown; pid?: unknown }
  try {
    owner = JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return false
  }
  if (owner.host !== hostname() || !Number.isInteger(owner.pid)) return false
  try {
    process.kill(Number(owner.pid), 0)
    return false
  } catch (error) {
    return systemErrorCode(error) === 'ESRCH'
  }
}

/** Removes the lockfile at `lockPath` where its owner is gone; only the holder of a second exclusive file checks and removes, so a live owner's lock is never removed. */
function removeStaleLock(lockPath: string) {
  const guard = `${lockPath}.recover`
  let fd: number
  try {
    fd = openSync(guard, 'wx')
  } catch {
    return
  }
  try {
    if (ownerGone(lockPath)) unlinkSync(lockPath)
  } finally {
    closeSync(fd)
    unlinkSync(guard)
  }
}

/** Serializes cross-process log updates and validation claims via an exclusive lockfile beside `logPath` that names its owner, taking over the lock of an owner that is gone. */
async function withLogLock<T>(logPath: string, fn: () => T): Promise<T> {
  const lockPath = `${logPath}.lock`
  const deadline = Date.now() + 10_000
  let fd: number | undefined
  while (fd === undefined) {
    try {
      fd = openSync(lockPath, 'wx')
    } catch (error) {
      if (systemErrorCode(error) !== 'EEXIST' || Date.now() >= deadline)
        throw new Refusal(
          `could not lock ${basename(logPath)}: another harness run holds ${basename(lockPath)}; delete it if none runs`,
        )
      removeStaleLock(lockPath)
      await new Promise((r) => setTimeout(r, 25))
    }
  }
  try {
    writeFileSync(fd, lockOwner)
    return fn()
  } finally {
    closeSync(fd)
    try {
      unlinkSync(lockPath)
    } catch {
      // lock already removed
    }
  }
}

/** {@link readLog}, after checking that the log's folder exists, so a run is not lost at its end. */
function checkedLog(path: string) {
  if (!existsSync(dirname(resolve(path)))) throw new NoInputError(`no folder for the log ${basename(path)}`)
  return readLog(path)
}

/** Where the rows and records of a run are: paths for the workers, or the values for a run in this thread. */
export type Data =
  | { paths: { rows: string; records: readonly string[] } }
  | { values: { rows: readonly Row[]; records: Records } }

type Job = { spec: string; stage: 'search' | 'validation'; powderSplit?: boolean }

type JobResult =
  | ({ id: string; variant: Pick<Variant, 'part' | 'parameters'> } & Scored)
  | { id?: string; error: string }

const loaded = (data: Data) =>
  'paths' in data
    ? { rows: readRows(data.paths.rows).rows, records: loadRecords([...data.paths.records]) }
    : data.values

/** One variant run in this thread; an error of the module is its result, with its first line and the module's id where it loaded. `onLoaded` is given that id before any row is scored. */
async function runJob(job: Job, data: Data, onLoaded?: (id: string) => void): Promise<JobResult> {
  let id: string | undefined
  try {
    const variant = await loadVariant(job.spec)
    id = await variantId(job.spec, variant)
    onLoaded?.(id)
    const { rows, records: read } = loaded(data)
    const records = variant.freeRun ? { ...read, freeRun: variant.freeRun } : read
    const scored =
      job.stage === 'search'
        ? searchRun(variant, rows, records)
        : validationRun(variant, rows, records, job.powderSplit === true)
    return { id, variant: { part: variant.part, parameters: variant.parameters }, ...scored }
  } catch (error) {
    const message = String(error instanceof Error ? error.message : error).split('\n')[0] ?? 'error'
    return { ...(id !== undefined && { id }), error: message }
  }
}

const workerKind = 'rangefoundry-variant-harness'

/** A worker's messages: the id of the module it loaded, before it scores a row, then its result. */
type WorkerMessage = { loaded: string } | { result: JobResult }

/** One job on a worker thread; a worker that errs or exits without a result fails under the id it reported, none where the module never loaded. */
function runWorkerJob(job: Job, data: Data): Promise<JobResult> {
  return new Promise<JobResult>((done) => {
    let id: string | undefined
    let settled = false
    const finish = (result: JobResult) => {
      if (settled) return
      settled = true
      done(result)
    }
    const fail = (message: string) => finish({ ...(id !== undefined && { id }), error: message })
    const worker = new Worker(new URL(import.meta.url), { workerData: { kind: workerKind, job, data } })
    worker.on('message', (message: WorkerMessage) => {
      if ('loaded' in message) id = message.loaded
      else finish(message.result)
    })
    worker.once('error', (error: Error) => fail(error.message.split('\n')[0] ?? 'error'))
    worker.once('exit', (code) => fail(`the worker exited with code ${code}`))
  })
}

/** The jobs on at most `threads` worker threads at once, in this thread for 0 or for data given as values. */
async function runAll(jobs: readonly Job[], data: Data, threads: number): Promise<JobResult[]> {
  if (threads === 0 || !('paths' in data)) {
    const out: JobResult[] = []
    for (const job of jobs) out.push(await runJob(job, data))
    return out
  }
  const results: JobResult[] = []
  let next = 0
  const lane = async () => {
    for (let i = next++; i < jobs.length; i = next++) {
      const job = jobs[i]
      if (job) results[i] = await runWorkerJob(job, data)
    }
  }
  await Promise.all(Array.from({ length: Math.min(threads, jobs.length) }, lane))
  return results
}

/** The entry of a run that failed, without scores; its message goes to stderr only, labeled with the module that failed (`m3` for the baseline), as a module's message can name a row's records. */
function failed(spec: string, id: string, stage: LogEntry['stage'], error: { by: string; message: string }): LogEntry {
  console.error(`${error.by}: ${error.message}`)
  return {
    id,
    module: basename(spec),
    part: null,
    parameters: null,
    stage,
    outcome: 'failed',
    reasons: [error.by === 'm3' ? 'baselineError' : 'moduleError'],
  }
}

/** The search entry of the module `spec` from its run `result` against the baseline's `base`; its id is that of the code the run loaded, the basename where it failed. */
function searchEntry(spec: string, base: Scored, result: JobResult): LogEntry {
  if ('error' in result)
    return failed(spec, result.id ?? basename(spec), 'search', { by: basename(spec), message: result.error })
  const { id } = result
  const { change, reasons, notes } = compared(base.scored, result.scored, false)
  const all = [...failedChecks(result, base), ...reasons]
  return {
    id,
    module: basename(spec),
    part: result.variant.part,
    parameters: result.variant.parameters,
    stage: 'search',
    outcome: all.length === 0 ? 'kept' : 'dropped',
    reasons: all,
    notes,
    scores: grouped(result.scored),
    change,
    checks: result.tally,
    sources: result.sources,
    omitted: result.omitted,
    fits: fitsSummary(result.fits),
    pressureCovered: pressureCovered(result.scored),
  }
}

/** The search on the training split: the baseline and each module of `specs` scored by leave-one-source-out, each kept where it fails no physical check ({@link failedChecks}) and the adoption rule holds on each of `maker-tested` and `independent` it can judge; the entries are appended to the log at `logPath`. */
export async function search(data: Data, specs: readonly string[], threads: number, logPath?: string) {
  if (logPath) checkedLog(logPath)
  const jobs = ['m3', ...specs].map((spec): Job => ({ spec, stage: 'search' }))
  const [base, ...results] = await runAll(jobs, data, threads)
  if (!base || 'error' in base)
    throw new DataError(`the baseline failed: ${base && 'error' in base ? base.error : 'no result'}`)
  const entries: LogEntry[] = [
    {
      id: 'm3',
      module: 'm3',
      part: base.variant.part,
      parameters: base.variant.parameters,
      stage: 'search',
      outcome: 'baseline',
      reasons: failedChecks(base),
      scores: grouped(base.scored),
      checks: base.tally,
      sources: base.sources,
      omitted: base.omitted,
    },
  ]
  for (const [i, result] of results.entries()) entries.push(searchEntry(nth(specs, i), base, result))
  if (logPath) {
    await withLogLock(logPath, () => {
      const log = readLog(logPath)
      writeLog(logPath, { ...log, entries: [...log.entries, ...entries] })
    })
  }
  return { notice: 'simulation, not load data' as const, entries }
}

/** Why the validation runs `base` (`m3`) and `result` (of `spec`, expected with `id`) give no entry, and whose the failure is; null where both ran. */
function runError(spec: string, id: string, base?: JobResult, result?: JobResult) {
  if (!base || 'error' in base) return { by: 'm3', message: base?.error ?? 'no result' }
  if (!result || 'error' in result) return { by: basename(spec), message: result?.error ?? 'no result' }
  if (result.id !== id) return { by: basename(spec), message: 'the module changed while it ran' }
  return null
}

/** The validation entry of `head`'s variant from the runs of the baseline and of the variant on the validation split: the adoption rule on both classes, the checks and the pressure label. */
function validationEntry(spec: string, head: LogEntry, base?: JobResult, result?: JobResult): LogEntry {
  const error = runError(spec, head.id, base, result)
  if (error || !base || 'error' in base || !result || 'error' in result)
    return {
      ...failed(spec, head.id, 'validation', error ?? { by: 'm3', message: 'no result' }),
      part: head.part,
      parameters: head.parameters,
    }
  const { change, reasons } = compared(base.scored, result.scored, true)
  const covered = pressureCovered(result.scored)
  const all = [...failedChecks(result, base), ...reasons, ...(covered ? [] : ['pressureLabel'])]
  return {
    ...head,
    outcome: all.length === 0 ? 'accepted' : 'rejected',
    reasons: all,
    scores: grouped(result.scored),
    change,
    checks: result.tally,
    fits: fitsSummary(result.fits),
    pressureCovered: covered,
    baselinePressureCovered: pressureCovered(base.scored),
  }
}

/** The validation step of a finalist: refused for a variant whose last search in the log did not keep it and for one the log already lists a validation of (also one that never finished); else, once the rows and records load, marked `started` in the log before any validation row is predicted, then accepted or rejected against the baseline on the validation split, a term per cartridge on its powder split. */
export async function validate(data: Data, spec: string, threads: number, logPath: string) {
  const variant = await loadVariant(spec)
  const id = await variantId(spec, variant)
  const assertEligible = (log: SearchLog) => {
    // a search that failed before the module loaded is logged under its name, and may have been of this code
    const last = log.entries.findLast((e) => e.stage === 'search' && (e.id === id || e.id === basename(spec)))
    if (last?.outcome !== 'kept')
      throw new Refusal(`the last search in the log did not keep ${basename(spec)} as it is now`)
    if (log.entries.some((e) => e.id === id && e.stage === 'validation'))
      throw new Refusal(`the validation split already judged ${basename(spec)}: at most once per finalist`)
  }
  assertEligible(checkedLog(logPath))
  const head = {
    id,
    module: basename(spec),
    part: variant.part,
    parameters: variant.parameters,
    stage: 'validation' as const,
  }
  loaded(data)
  // atomically re-check eligibility and claim the once-per-finalist validation slot across CLI processes
  await withLogLock(logPath, () => {
    const log = checkedLog(logPath)
    assertEligible(log)
    log.entries.push({ ...head, outcome: 'started', reasons: [] })
    writeLog(logPath, log)
  })
  const [base, result] = await runAll(
    ['m3', spec].map((s): Job => ({ spec: s, stage: 'validation', powderSplit: variant.perCartridge === true })),
    data,
    threads,
  )
  const entry = validationEntry(spec, { ...head, outcome: 'started', reasons: [] }, base, result)
  await withLogLock(logPath, () => {
    const after = readLog(logPath)
    writeLog(logPath, { ...after, entries: [...after.entries, entry] })
  })
  return { notice: 'simulation, not load data' as const, entry }
}

if (!isMainThread && workerData?.kind === workerKind) {
  const { job, data }: { job: Job; data: Data } = workerData
  // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a worker thread's port has no origin
  const post = (message: WorkerMessage) => parentPort?.postMessage(message)
  post({ result: await runJob(job, data, (id) => post({ loaded: id })) })
} else if (import.meta.main) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      rows: { type: 'string' },
      records: { type: 'string', multiple: true },
      log: { type: 'string' },
      threads: { type: 'string' },
      validate: { type: 'string' },
    },
  })
  const threads = values.threads === undefined ? availableParallelism() : Number(values.threads)
  const modules =
    values.validate === undefined ? positionals.length > 0 : values.validate !== '' && positionals.length === 0
  if (!values.rows || values.rows === '-' || !values.log || !/^\d+$/.test(values.threads ?? '0') || !modules) {
    console.error(
      'usage: variant-harness.mts --rows <rows.csv|folder> (no stdin) [--records <dir>]... --log <search-log.json> [--threads <n>] (<module>... | --validate <module>)',
    )
    process.exit(2)
  }
  const data = { paths: { rows: values.rows, records: values.records ?? [] } }
  try {
    const result = values.validate
      ? await validate(data, values.validate, threads, values.log)
      : await search(data, positionals, threads, values.log)
    console.log(JSON.stringify(result, null, 2))
  } catch (error) {
    if (!(error instanceof ExpectedError)) throw error
    console.error(error.message)
    process.exit(1)
  }
}
