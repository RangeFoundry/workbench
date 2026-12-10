// The variant harness of apps/docs/docs/models/validation.md; it prints and logs aggregates only
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { basename, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { energyAtTemperature, interior, powderConfidenceRules } from '@rangefoundry/ballistics'
import { compareKeys } from '@rangefoundry/schema'
import { nth } from '@rangefoundry/statistics'
import { classGain, groupsOf, pairOutcomes } from '../src/before-after.ts'
import { DataError, Refusal } from '../src/errors.ts'
import { estimatedNotUsed, type InteriorModel, type Outcome, outcomes } from '../src/evaluate.ts'
import { fittedOn } from '../src/fit.ts'
import { groupBySourceClass, halfWidthOf, isUsed, metricsOf } from '../src/metrics.ts'
import { builtInName, loadModel, moduleFiles } from '../src/model.ts'
import { loadRecords, type Records } from '../src/records.ts'
import type { Metrics } from '../src/result.ts'
import { type Row, readRows, type SourceClass, sourceClasses } from '../src/rows.ts'
import { powderHalfOf, type Split, splitOf } from '../src/split.ts'
import { percentile } from '../src/stats.ts'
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
  /** After the powder fit of a fold: the model of the fold, fitted to the used outcomes of its own fit rows under the fitted records, and numbers for the log that name no cartridge. */
  fit?: (
    kept: readonly Outcome[],
    records: Records,
  ) => { interior: InteriorModel; summary: Record<string, number | null> }
}

/** The velocity sigma of `verify --params fit-on-training` by default. */
const velocitySigma = 0.03

/** A class with fewer common used rows cannot show a gain; the owner checks the rest before publishing. */
const minRows = 5

/** Relative slack of the energy balance and of a falling velocity: the integrator's tolerance is 1e-9. */
const tolerance = 1e-6

/** The classes a gain has to hold on (`validation.md`, Decisions). */
const gainClasses: readonly SourceClass[] = ['maker-tested', 'independent']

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

/** What a run of one variant gives: its scored rows, the check counts, the falling steps, the folds and the numbers of its own fits. */
export interface Scored {
  scored: Outcome[]
  tally: Tally
  falls: string[]
  sources: number
  omitted: { sources: number; rows: number } | null
  fits: Record<string, number | null>[]
}

/** `records` fitted under `variant` to `kept`, the variant's own terms to `own` (default `kept`), and the held rows scored under the model of the fold with the checks, each with its index among all rows. */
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
  run: Pick<Scored, 'tally' | 'fits'>,
) {
  let fitted: Records
  try {
    fitted = fittedOn(part.kept, records, variant.interior, { velocitySigma, held: part.held })
  } catch (error) {
    if (error instanceof Refusal || error instanceof DataError) return null
    throw error
  }
  const keptOut = estimatedNotUsed(outcomes(part.kept, fitted, variant.interior, ['training']))
  if (!keptOut.some(isUsed)) return null
  const ownOut = part.own ? estimatedNotUsed(outcomes(part.own, fitted, variant.interior, [part.split])) : keptOut
  const fold = variant.fit?.(ownOut.filter(isUsed), fitted)
  if (fold) run.fits.push(fold.summary)
  const model = checked(fold?.interior ?? variant.interior, run.tally)
  const heldOut = estimatedNotUsed(outcomes(part.held, fitted, model, [part.split])).map((o) => ({
    ...o,
    index: nth(part.heldIndex, o.index),
  }))
  return { keptOut, heldOut }
}

/** The training `rows` scored under `variant` by leave-one-source-out: each source (`table` label; the rows without one form one source, as for the pressure bound) held out in turn and scored with the burn coefficients and the variant's own terms fitted to the training rows of the other sources. */
export function searchRun(variant: Variant, rows: readonly Row[], records: Records): Scored {
  const training = rows.flatMap((r) => (splitOf(r.cartridge) === 'training' ? [{ ...r, table: r.table ?? '' }] : []))
  const run = { tally: newTally(), fits: [] as Scored['fits'] }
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
  run.tally.velocityFallsWithCharge = falls.length
  return { scored, ...run, falls, sources: folds?.sources ?? 0, omitted: folds?.omitted ?? null }
}

/** The validation rows of `rows` scored under `variant` with the burn coefficients fitted to all training rows, as `verify --params fit-on-training`; on the `powderSplit` only the rows of `held` powders are scored and the variant's own terms are fitted to those of `fit` powders. Each scored row has its index among all validation rows; test rows are never read. */
export function validationRun(variant: Variant, rows: readonly Row[], records: Records, powderSplit: boolean): Scored {
  const kept = rows.filter((r) => splitOf(r.cartridge) === 'training')
  const validation = rows.filter((r) => splitOf(r.cartridge) === 'validation')
  const indexed = validation.map((row, index) => ({ row, index }))
  const held = powderSplit ? indexed.filter(({ row }) => powderHalfOf(row.powder) === 'held') : indexed
  const own = powderSplit ? validation.filter((r) => powderHalfOf(r.powder) === 'fit') : undefined
  const run = { tally: newTally(), fits: [] as Scored['fits'] }
  const part = {
    kept,
    ...(own && { own }),
    held: held.map((h) => h.row),
    heldIndex: held.map((h) => h.index),
    split: 'validation' as const,
  }
  const scored = scoreFold(variant, records, part, run)?.heldOut ?? []
  const falls = fallingSteps(scored)
  run.tally.velocityFallsWithCharge = falls.length
  return { scored, ...run, falls, sources: 0, omitted: null }
}

/** The median and P90 of the velocity and the pressure error, the used rows and the charge elasticity ratio of the velocity. */
const scoresOf = (m: Metrics) => ({
  rows: m.rows.used,
  velocity: m.velocity && { median: m.velocity.median, p90: m.velocity.p90 },
  pressure: m.pressure && { median: m.pressure.median, p90: m.pressure.p90, rows: m.pressure.rows },
  elasticityRatio: m.elasticity?.velocity?.ratio ?? null,
})

/** The source classes of `scored` with at least {@link minRows} used rows and their metrics; a smaller group is not logged. */
function classesOf(scored: readonly Outcome[]) {
  const groups = groupBySourceClass(scored, null)
  return sourceClasses.flatMap((c) => {
    const m = groups[c]
    return m && m.rows.used >= minRows ? [[c, m] as const] : []
  })
}

/** All rows and per source class of at least {@link minRows} used rows. */
const grouped = (scored: readonly Outcome[]) => ({
  overall: scoresOf(metricsOf(scored, null)),
  bySourceClass: Object.fromEntries(classesOf(scored).map(([c, m]) => [c, scoresOf(m)])),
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

/** The change of `candidate` against `base` (`groupsOf` of the validation page's before and after, on the rows both used) and the reasons it is no gain: the adoption rule on each of {@link gainClasses} with numbers, the elasticity rule on all rows, and a row the candidate alone refuses. `strict` (validation) needs both classes; the search notes a class without numbers as not judged and needs one. */
export function compared(base: readonly Outcome[], candidate: readonly Outcome[], strict: boolean) {
  const change = groupsOf(paired(base, candidate))
  const decided = gainClasses.map((cls) => ({ cls, gain: classGain(change.bySourceClass, cls) }))
  const unjudged = decided.flatMap((d) => (d.gain === null ? [d.cls] : []))
  const { before, after } = change.all
  const elasticityWorse =
    before.elasticity !== null &&
    after.elasticity !== null &&
    Math.abs(after.elasticity - 1) - Math.abs(before.elasticity - 1) > 0.05
  const reasons = [
    ...decided.flatMap((d) => (d.gain === false ? [`noGain:${d.cls}`] : [])),
    ...(strict || unjudged.length === gainClasses.length ? unjudged.map((cls) => `tooFewRows:${cls}`) : []),
    ...(elasticityWorse ? ['elasticity'] : []),
    ...(change.all.refusedByOneOnly.after > 0 ? ['refusesRows'] : []),
  ]
  return { change, reasons, notes: strict ? [] : unjudged.map((cls) => `notJudged:${cls}`) }
}

/** The checks `run` fails where `base` does not: more energy or pressure failures, or a falling step the unchanged model does not have on the same rows. */
function failedChecks(run: Pick<Scored, 'tally' | 'falls'>, base?: Pick<Scored, 'tally' | 'falls'>) {
  const baseFalls = new Set(base?.falls)
  return checks.filter((c) =>
    c === 'velocityFallsWithCharge' ? run.falls.some((f) => !baseFalls.has(f)) : run.tally[c] > (base?.tally[c] ?? 0),
  )
}

/** Half the last digit of the pressure label, which is printed to 0.1 %. */
const labelRounding = 0.0005

/** Whether the pressure label of #155, the held-out pressure P90 of all rows, covers the pressure P90 of all `scored` rows with at least {@link minRows} pressure rows. */
export function pressureCovered(scored: readonly Outcome[]) {
  const m = metricsOf(scored, null).pressure
  return !m || m.rows < minRows || m.p90 <= powderConfidenceRules.pressureModelError + labelRounding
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

/** The variant a module path exports, `baseline` for `m3`; a `DataError` for a module without one. */
export async function loadVariant(spec: string): Promise<Variant> {
  if (spec === 'm3') return baseline
  const loaded: { variant?: Variant } = await import(pathToFileURL(resolve(spec)).href)
  const variant = loaded.variant
  if (!variant || typeof variant.interior !== 'function')
    throw new DataError(`the module ${basename(spec)} exports no variant`)
  return variant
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
  if (!log || !Array.isArray(log.entries)) throw new DataError(`${basename(path)} is no search log`)
  return { notice: 'simulation, not load data', entries: log.entries }
}

const writeLog = (path: string, log: SearchLog) => writeFileSync(path, `${JSON.stringify(log, null, 2)}\n`)

/** Where the rows and records of a run are: paths for the workers, or the values for a run in this thread. */
export type Data =
  | { paths: { rows: string; records: readonly string[] } }
  | { values: { rows: readonly Row[]; records: Records } }

type Job = { spec: string; stage: 'search' | 'validation'; powderSplit?: boolean }

type JobResult = ({ variant: Pick<Variant, 'part' | 'parameters'> } & Scored) | { error: string }

const loaded = (data: Data) =>
  'paths' in data
    ? { rows: readRows(data.paths.rows).rows, records: loadRecords([...data.paths.records]) }
    : data.values

/** One variant run in this thread; an error of the module is its result, with its first line. */
async function runJob(job: Job, data: Data): Promise<JobResult> {
  try {
    const variant = await loadVariant(job.spec)
    const { rows, records } = loaded(data)
    const scored =
      job.stage === 'search'
        ? searchRun(variant, rows, records)
        : validationRun(variant, rows, records, job.powderSplit === true)
    return { variant: { part: variant.part, parameters: variant.parameters }, ...scored }
  } catch (error) {
    return { error: String(error instanceof Error ? error.message : error).split('\n')[0] ?? 'error' }
  }
}

const workerKind = 'rangefoundry-variant-harness'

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
      results[i] = await new Promise<JobResult>((done) => {
        const worker = new Worker(new URL(import.meta.url), { workerData: { kind: workerKind, job: jobs[i], data } })
        worker.once('message', done)
        worker.once('error', (error: Error) => done({ error: error.message.split('\n')[0] ?? 'error' }))
        worker.once('exit', (code) => done({ error: `the worker exited with code ${code}` }))
      })
    }
  }
  await Promise.all(Array.from({ length: Math.min(threads, jobs.length) }, lane))
  return results
}

/** The entry of a run that failed, without scores; its message goes to stderr only, as a module's message can name a row's records. */
function failed(spec: string, id: string, stage: LogEntry['stage'], error: string): LogEntry {
  console.error(`${basename(spec)}: ${error}`)
  return {
    id,
    module: basename(spec),
    part: null,
    parameters: null,
    stage,
    outcome: 'failed',
    reasons: ['moduleError'],
  }
}

/** The id of a module, or its basename where it cannot be read or loaded. */
async function idOf(spec: string) {
  try {
    return await variantId(spec, await loadVariant(spec))
  } catch {
    return basename(spec)
  }
}

/** The search entry of the module `spec` from its run `result` against the baseline's `base`. */
async function searchEntry(spec: string, base: Scored, result: JobResult): Promise<LogEntry> {
  const id = await idOf(spec)
  if ('error' in result) return failed(spec, id, 'search', result.error)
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

/** The search on the training split: the baseline and each module of `specs` scored by leave-one-source-out, each kept where it fails no physical check more often than the baseline and the adoption rule holds on each of `maker-tested` and `independent` it can judge; the entries are appended to the log at `logPath`. */
export async function search(data: Data, specs: readonly string[], threads: number, logPath?: string) {
  if (logPath) readLog(logPath)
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
  for (const [i, result] of results.entries()) entries.push(await searchEntry(nth(specs, i), base, result))
  if (logPath) {
    const log = readLog(logPath)
    writeLog(logPath, { ...log, entries: [...log.entries, ...entries] })
  }
  return { notice: 'simulation, not load data' as const, entries }
}

/** The validation entry of `head`'s variant from the runs of the baseline and of the variant on the validation split: the adoption rule on both classes, the checks and the pressure label. */
function validationEntry(spec: string, head: LogEntry, base?: JobResult, result?: JobResult): LogEntry {
  if (!base || 'error' in base || !result || 'error' in result) {
    const error = [base, result].flatMap((r) => (r && 'error' in r ? [r.error] : []))[0] ?? 'no result'
    return { ...failed(spec, head.id, 'validation', error), part: head.part, parameters: head.parameters }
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

/** The validation step of a finalist: refused for a variant the log does not list as kept and for one it already lists a validation of (also one that never finished); else marked `started` in the log before any validation row is predicted, then accepted or rejected against the baseline on the validation split, a term per cartridge on its powder split. */
export async function validate(data: Data, spec: string, threads: number, logPath: string) {
  const variant = await loadVariant(spec)
  const id = await variantId(spec, variant)
  const log = readLog(logPath)
  if (!log.entries.some((e) => e.id === id && e.stage === 'search' && e.outcome === 'kept'))
    throw new Refusal(`the log lists no search that kept ${basename(spec)} as it is now`)
  if (log.entries.some((e) => e.id === id && e.stage === 'validation'))
    throw new Refusal(`the validation split already judged ${basename(spec)}: at most once per finalist`)
  const head = {
    id,
    module: basename(spec),
    part: variant.part,
    parameters: variant.parameters,
    stage: 'validation' as const,
  }
  log.entries.push({ ...head, outcome: 'started', reasons: [] })
  writeLog(logPath, log)
  const [base, result] = await runAll(
    ['m3', spec].map((s): Job => ({ spec: s, stage: 'validation', powderSplit: variant.perCartridge === true })),
    data,
    threads,
  )
  const entry = validationEntry(spec, { ...head, outcome: 'started', reasons: [] }, base, result)
  const after = readLog(logPath)
  writeLog(logPath, { ...after, entries: [...after.entries, entry] })
  return { notice: 'simulation, not load data' as const, entry }
}

if (!isMainThread && workerData?.kind === workerKind) {
  const { job, data }: { job: Job; data: Data } = workerData
  // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a worker thread's port has no origin
  parentPort?.postMessage(await runJob(job, data))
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
  if (
    !values.rows ||
    !values.log ||
    !(Number.isInteger(threads) && threads >= 0) ||
    (!values.validate && positionals.length === 0)
  ) {
    console.error(
      'usage: variant-harness.mts --rows <rows.csv|folder> [--records <dir>]... --log <search-log.json> [--threads <n>] (<module>... | --validate <module>)',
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
    if (!(error instanceof Refusal || error instanceof DataError)) throw error
    console.error(error.message)
    process.exit(1)
  }
}
