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
import { DataError, Refusal } from '../src/errors.ts'
import { estimatedNotUsed, type InteriorModel, type Outcome, outcomes } from '../src/evaluate.ts'
import { fittedOn } from '../src/fit.ts'
import { changeOf, groupBySourceClass, halfWidthOf, isUsed, metricsOf } from '../src/metrics.ts'
import { builtInName, loadModel, moduleFiles } from '../src/model.ts'
import { loadRecords, type Records } from '../src/records.ts'
import type { Metrics } from '../src/result.ts'
import { type Row, readRows, type SourceClass, sourceClasses } from '../src/rows.ts'
import { type Split, splitOf } from '../src/split.ts'
import { percentile } from '../src/stats.ts'
import { leaveOneSourceOut, type SubsetScorer } from '../src/validation-splits.ts'

/** A variant of one part of the interior model, as a harness module exports it under the name `variant`. */
export interface Variant {
  /** The part of the model it replaces, such as `free-run`. */
  part: string
  /** Its fixed parameters, for the log. */
  parameters: Readonly<Record<string, number>>
  /** A term per cartridge: the cartridge split cannot hold it out, so the validation step needs the powder split of #27. */
  perCartridge?: boolean
  /** The model the powder fit runs. */
  interior: InteriorModel
  /** After the powder fit of a fold: the model of the fold, fitted to its used training outcomes under the fitted records, and numbers for the log that name no cartridge. */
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

/** Pairs of the used `scored` rows of one ladder (cartridge, bullet, printed bullet of a stand-in, powder, table, barrel, COAL, temperature) whose model velocity falls from a charge to the next larger one. */
export function fallingLadders(scored: readonly Outcome[]) {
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
  let falls = 0
  for (const ladder of ladders.values()) {
    const sorted = ladder.toSorted((a, b) => a.row.charge - b.row.charge)
    for (let i = 1; i < sorted.length; i++) {
      const [a, b] = [nth(sorted, i - 1), nth(sorted, i)]
      if (b.row.charge > a.row.charge && b.prediction.velocity < a.prediction.velocity * (1 - tolerance)) falls++
    }
  }
  return falls
}

/** What a run of one variant gives: its scored rows, the check counts, the folds and the numbers of its own fits. */
export interface Scored {
  scored: Outcome[]
  tally: Tally
  sources: number
  omitted: { sources: number; rows: number } | null
  fits: Record<string, number | null>[]
}

/** `records` fitted under `variant` to `kept`, the model of the fold and the held rows scored under it with the checks, each with its index among all rows. */
function scoreFold(
  variant: Variant,
  records: Records,
  part: { kept: readonly Row[]; held: readonly Row[]; heldIndex: readonly number[]; split: Split },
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
  const fold = variant.fit?.(keptOut.filter(isUsed), fitted)
  if (fold) run.fits.push(fold.summary)
  const model = checked(fold?.interior ?? variant.interior, run.tally)
  const heldOut = estimatedNotUsed(outcomes(part.held, fitted, model, [part.split])).map((o, i) => ({
    ...o,
    index: nth(part.heldIndex, i),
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
  run.tally.velocityFallsWithCharge = fallingLadders(scored)
  return { scored, ...run, sources: folds?.sources ?? 0, omitted: folds?.omitted ?? null }
}

/** The validation rows of `rows` scored under `variant` fitted to all its training rows, as `verify --params fit-on-training`; test rows are never read. */
export function validationRun(variant: Variant, rows: readonly Row[], records: Records): Scored {
  const kept = rows.filter((r) => splitOf(r.cartridge) === 'training')
  const held = rows.filter((r) => splitOf(r.cartridge) === 'validation')
  const run = { tally: newTally(), fits: [] as Scored['fits'] }
  const fold = scoreFold(variant, records, { kept, held, heldIndex: held.map((_, i) => i), split: 'validation' }, run)
  const scored = fold?.heldOut ?? []
  run.tally.velocityFallsWithCharge = fallingLadders(scored)
  return { scored, ...run, sources: 0, omitted: null }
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

/** The indices of the used rows of `list`. */
const usedBy = (list: readonly Outcome[]) => new Set(list.filter(isUsed).map((o) => o.index))

/** All rows and per source class of at least {@link minRows} used rows. */
const grouped = (scored: readonly Outcome[]) => ({
  overall: scoresOf(metricsOf(scored, null)),
  bySourceClass: Object.fromEntries(classesOf(scored).map(([c, m]) => [c, scoresOf(m)])),
})

/** Why `candidate` fails the error part of the adoption rule of validation.md against `base` (same rows): a median less than 0.1 points lower or a higher P90; empty when it holds. */
function gainFails(base: Metrics, candidate: Metrics) {
  const [b, c] = [base.velocity, candidate.velocity]
  if (!b || !c) return ['noVelocity']
  return [...(c.median <= b.median - 0.001 ? [] : ['medianNotLower']), ...(c.p90 <= b.p90 ? [] : ['p90Higher'])]
}

/** Whether `candidate` moves the velocity charge elasticity ratio more than 0.05 further from 1 than `base`, false where either has none. */
function elasticityWorse(base: Metrics, candidate: Metrics) {
  const rb = base.elasticity?.velocity?.ratio
  const rc = candidate.elasticity?.velocity?.ratio
  return rb != null && rc != null && Math.abs(rc - 1) - Math.abs(rb - 1) > 0.05
}

/** The change of `candidate` against `base` on the rows both used, overall and per source class of at least {@link minRows} of them, and the reasons it is no gain: the median and P90 rule on each of {@link gainClasses} with enough rows, the elasticity rule on all rows. `strict` (validation) needs both classes; the search notes a class with too few rows as not judged and needs one. */
export function compared(base: readonly Outcome[], candidate: readonly Outcome[], strict: boolean) {
  const inCandidate = usedBy(candidate)
  const both = new Set([...usedBy(base)].filter((i) => inCandidate.has(i)))
  const common = (list: readonly Outcome[]) => list.filter((o) => isUsed(o) && both.has(o.index))
  const [b, c] = [common(base), common(candidate)]
  const cc = groupBySourceClass(c, null)
  const bc = new Map(classesOf(b))
  const judged = gainClasses.flatMap((cls) => {
    const [mb, mc] = [bc.get(cls), cc[cls]]
    return mb && mc ? [{ cls, mb, mc }] : []
  })
  const unjudged = gainClasses.filter((cls) => !judged.some((j) => j.cls === cls))
  const [all, allCandidate] = [metricsOf(b, null), metricsOf(c, null)]
  const reasons = [
    ...judged.flatMap(({ cls, mb, mc }) => gainFails(mb, mc).map((r) => `${r}:${cls}`)),
    ...(strict || judged.length === 0 ? unjudged.map((cls) => `tooFewRows:${cls}`) : []),
    ...(elasticityWorse(all, allCandidate) ? ['elasticity'] : []),
  ]
  return {
    change: {
      rows: both.size,
      overall: changeOf(all, allCandidate),
      bySourceClass: Object.fromEntries([...bc].map(([cls, m]) => [cls, changeOf(m, cc[cls])])),
    },
    reasons,
    notes: strict ? [] : unjudged.map((cls) => `notJudged:${cls}`),
  }
}

/** The checks `tally` counts more failures of than `base` does: a failure the unchanged model shares on the same rows is not the variant's. */
const failedChecks = (tally: Tally, base?: Tally) => checks.filter((c) => tally[c] > (base?.[c] ?? 0))

/** Whether the pressure label of #155 covers the held-out pressure P90 of `scored`, overall and per class with at least {@link minRows} pressure rows. */
export function pressureCovered(scored: readonly Outcome[]) {
  const label = powderConfidenceRules.pressureModelError
  const groups = groupBySourceClass(scored, null)
  const all = [metricsOf(scored, null), ...sourceClasses.flatMap((c) => groups[c] ?? [])]
  return all.every((m) => !m.pressure || m.pressure.rows < minRows || m.pressure.p90 <= label)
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

export function readLog(path: string): SearchLog {
  if (!existsSync(path)) return { notice: 'simulation, not load data', entries: [] }
  const log: SearchLog = JSON.parse(readFileSync(path, 'utf8'))
  return log
}

const writeLog = (path: string, log: SearchLog) => writeFileSync(path, `${JSON.stringify(log, null, 2)}\n`)

/** Where the rows and records of a run are: paths for the workers, or the values for a run in this thread. */
export type Data =
  | { paths: { rows: string; records: readonly string[] } }
  | { values: { rows: readonly Row[]; records: Records } }

type Job = { spec: string; stage: 'search' | 'validation' }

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
    const scored = (job.stage === 'search' ? searchRun : validationRun)(variant, rows, records)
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
  const all = [...failedChecks(result.tally, base.tally), ...reasons]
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
      reasons: failedChecks(base.tally),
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
  const all = [...failedChecks(result.tally, base.tally), ...reasons, ...(covered ? [] : ['pressureLabel'])]
  return {
    ...head,
    outcome: all.length === 0 ? 'accepted' : 'rejected',
    reasons: all,
    scores: grouped(result.scored),
    change,
    checks: result.tally,
    fits: fitsSummary(result.fits),
    pressureCovered: covered,
  }
}

/** The validation step of a finalist: refused for a per-cartridge term, for a variant the log does not list as kept and for one it already lists a validation of (also one that never finished); else marked `started` in the log before any validation row is predicted, then accepted or rejected against the baseline on the validation split. */
export async function validate(data: Data, spec: string, threads: number, logPath: string) {
  const variant = await loadVariant(spec)
  const id = await variantId(spec, variant)
  const log = readLog(logPath)
  if (variant.perCartridge)
    throw new Refusal(`${basename(spec)} is a term per cartridge: its validation needs the powder split of #27`)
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
    ['m3', spec].map((s): Job => ({ spec: s, stage: 'validation' })),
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
