// The variant harness of apps/docs/docs/cli.md: interior model variants scored alike on training rows only (#292, selection rules of #162); it prints aggregates only
import { existsSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { parseArgs } from 'node:util'
import { Worker } from 'node:worker_threads'
import type { InteriorLoad, InteriorRun } from '@rangefoundry/ballistics'
import { compareKeys } from '@rangefoundry/schema'
import { InputError, nth } from '@rangefoundry/statistics'
import { classesGain, fewestRows, groupsOf, keepsElasticity, pairOutcomes } from '../src/before-after.ts'
import { estimatedNotUsed } from '../src/commands.ts'
import { Refusal } from '../src/errors.ts'
import { type InteriorModel, loadOf, type Outcome, outcomes } from '../src/evaluate.ts'
import { fittedOn } from '../src/fit.ts'
import { isUsed } from '../src/metrics.ts'
import { builtInName, loadModel } from '../src/model.ts'
import type { Records } from '../src/records.ts'
import { type Row, readRows } from '../src/rows.ts'
import { splitOf, splitSalt } from '../src/split.ts'

/** The charge of the probe of {@link checkNames} `velocityFallsWithCharge`, over the row's charge: a step of a load ladder. */
const chargeStep = 1.02

/** The velocity sigma of `fit` by default, a fraction of the velocity. */
const velocitySigma = 0.03

/** Relative tolerance of the energy balance: the terms of core add up to 1e-12, so a gap above this is the variant's, not rounding. */
const energyTolerance = 1e-6

/** What the protocol fixes for every model, carried in the result so a log names the rules it was made by. */
export const protocol = {
  split: 'training',
  splitSalt,
  folds: 'leave-one-source-out',
  fit: { velocitySigma },
  chargeStep,
  energyTolerance,
  fewestRows,
  rule: 'every check passed, no row or charge probe the unchanged model runs refused; median velocity error at least 0.1 percentage points lower and P90 not higher on maker-tested and independent; elasticity ratio of all rows not more than 0.05 further from 1; pressure median and P90 of all rows not higher',
} as const

/** The physical checks a variant must pass on every load it is scored on. */
export const checkNames = ['energyBalance', 'velocityFallsWithCharge', 'negativePressure'] as const

type Check = (typeof checkNames)[number]

/** Per check the runs it read and those that failed it: the energy and pressure of each run and of its probe, the velocity once per probe. */
type Checks = Record<Check, { runs: number; failed: number }>

const noChecks = (): Checks => ({
  energyBalance: { runs: 0, failed: 0 },
  velocityFallsWithCharge: { runs: 0, failed: 0 },
  negativePressure: { runs: 0, failed: 0 },
})

const near = (a: number, b: number) => Math.abs(a - b) <= energyTolerance * Math.max(Math.abs(a), Math.abs(b))

/** Whether the energy terms of `run` are finite and not below 0 and the burnt fraction `z` is above 0 and at most 1. */
function termsOf(run: Partial<InteriorRun>) {
  const { energy: e, muzzleBurntFraction: z = Number.NaN } = run
  if (!e || !(z > 0 && z <= 1)) return null
  const terms = [e.gas, e.translation, e.rotation, e.gasKinetic, e.resistance, e.heat, e.leakage]
  return terms.every((t) => Number.isFinite(t) && t >= 0) ? { terms, translation: e.translation, z } : null
}

/** Whether the energy terms of `run` ({@link termsOf}) add up to the energy released by its burnt fraction, and the projectile's translation term and muzzle energy are those of its muzzle velocity. */
function balanced(run: Partial<InteriorRun>, bulletMass: number) {
  const { muzzleEnergy = Number.NaN, efficiency = Number.NaN, muzzleVelocity: v = Number.NaN } = run
  const own = termsOf(run)
  if (!own || !(efficiency > 0)) return false
  // efficiency is muzzle energy over m_c Q, so this is m_c Q z of the variant's own energy
  const released = (muzzleEnergy / efficiency) * own.z
  const kinetic = 0.5 * bulletMass * v * v
  const sum = own.terms.reduce((total, t) => total + t, 0)
  return near(sum, released) && near(own.translation, kinetic) && near(muzzleEnergy, kinetic)
}

/** Whether a peak, muzzle or point pressure of `run` is below 0 or not a number. */
function negativePressure(run: Partial<InteriorRun>) {
  const peaks = [
    run.peakBreechPressure,
    run.maxBasePressure,
    run.maxMeanPressure,
    run.muzzleBreechPressure,
    run.muzzleBasePressure,
    run.muzzleMeanPressure,
  ]
  const points = (run.points ?? []).flatMap((p) => [p.breechPressure, p.basePressure, p.meanPressure])
  return [...peaks, ...points].some((p) => !(p !== undefined && p >= 0))
}

/** The run of `model` on `load`, null where it refuses it as bad input or gives no valid run. */
function runOf(model: InteriorModel, load: InteriorLoad): Partial<InteriorRun> | null {
  try {
    const result = model(load)
    return result.valid ? result : null
  } catch (error) {
    if (error instanceof InputError) return null
    throw error
  }
}

/** Adds the checks of `load` under `model` to `checks`: the energy balance and the pressures of its run and of the probe at {@link chargeStep} times its charge, and whether the probe's velocity falls below the run's; whether both runs were valid. */
function check(model: InteriorModel, load: InteriorLoad, checks: Checks) {
  const at = runOf(model, load)
  if (!at) return false
  const probe = runOf(model, { ...load, charge: load.charge * chargeStep })
  const count = (name: Check, failed: boolean) => {
    checks[name].runs++
    if (failed) checks[name].failed++
  }
  for (const run of probe ? [at, probe] : [at]) {
    count('energyBalance', !balanced(run, load.bullet.mass))
    count('negativePressure', negativePressure(run))
  }
  if (probe) count('velocityFallsWithCharge', (probe.muzzleVelocity ?? 0) < (at.muzzleVelocity ?? 0))
  return probe !== null
}

/** The training rows of `rows` with a stated source, by their position among the rows read: the rows every fold is drawn from. */
const pooled = (rows: readonly Row[]) =>
  rows.flatMap((row, index) =>
    splitOf(row.cartridge) === 'training' && row.table !== undefined ? [{ row, index }] : [],
  )

/** The sources of the training rows of `rows`, sorted: one fold each. */
export const sourcesOf = (rows: readonly Row[]) =>
  [...new Set(pooled(rows).map(({ row }) => row.table ?? ''))].toSorted(compareKeys)

/** What one fold gives: the outcomes of the held-out source's rows by their position among the rows read, the checks of their loads, and the rows whose probe ran. */
export interface FoldScore {
  scored: Outcome[]
  checks: Checks
  /** The positions among the rows read of the rows whose run and charge probe were both valid. */
  probed: number[]
}

/** The fold of `source`: its training rows scored under `model` by a fit on the training rows of the other stated sources, each used row's load checked. */
export function scoreSource(rows: readonly Row[], records: Records, model: InteriorModel, source: string): FoldScore {
  const all = pooled(rows)
  const held = all.filter(({ row }) => row.table === source)
  const kept = all.filter(({ row }) => row.table !== source).map(({ row }) => row)
  const checks = noChecks()
  const fitted = fittedOn(kept, records, model, { velocitySigma, held: held.map(({ row }) => row) })
  const scored = estimatedNotUsed(
    outcomes(
      held.map(({ row }) => row),
      fitted,
      model,
      ['training'],
    ),
  ).map((o, k) => ({ ...o, index: nth(held, k).index }))
  const probed: number[] = []
  for (const [k, o] of scored.entries()) {
    const load = isUsed(o) ? loadOf(nth(held, k).row, fitted) : undefined
    if (load !== undefined && typeof load !== 'string' && check(model, load, checks)) probed.push(o.index)
  }
  return { scored, checks, probed }
}

/** One job of the pool: a model by the spec `loadModel` reads, and a source. */
export interface Job {
  model: string
  source: string
}

/** What a worker gives for a job: its fold, or `failed` where a variant threw or gave a result the harness cannot read. */
export type JobResult = FoldScore | { failed: true }

/** Runs `jobs` on at most `threads` worker threads, each reading `rows` and `records` once; the results in the order of `jobs`. */
async function runPool(jobs: readonly Job[], data: { rows: string; records: readonly string[] }, threads: number) {
  const results: JobResult[] = []
  let next = 0
  const workers = Array.from(
    { length: Math.max(1, Math.min(threads, jobs.length)) },
    () => new Worker(new URL('./harness-worker.mts', import.meta.url), { workerData: data }),
  )
  try {
    await Promise.all(
      workers.map(
        (worker) =>
          new Promise<void>((resolve, reject) => {
            let current = -1
            const take = () => {
              if (next >= jobs.length) return resolve()
              current = next++
              // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a worker thread, not a window: no origin
              worker.postMessage(nth(jobs, current))
            }
            worker.on('message', (result: JobResult) => {
              results[current] = result
              take()
            })
            worker.on('error', reject)
            worker.on('exit', (code) => reject(new Error(`a harness worker stopped with code ${code}`)))
            take()
          }),
      ),
    )
  } finally {
    await Promise.all(workers.map((w) => w.terminate()))
  }
  return results
}

/** The folds of one model put together: its outcomes by row position and its checks summed; null where it failed in a fold. */
function assemble(results: readonly JobResult[]) {
  const folds: FoldScore[] = []
  for (const r of results) {
    if ('failed' in r) return null
    folds.push(r)
  }
  const checks = noChecks()
  for (const f of folds)
    for (const c of checkNames) {
      checks[c].runs += f.checks[c].runs
      checks[c].failed += f.checks[c].failed
    }
  return {
    scored: folds.flatMap((f) => f.scored).toSorted((a, b) => a.index - b.index),
    checks,
    probed: new Set(folds.flatMap((f) => f.probed)),
  }
}

type Assembled = NonNullable<ReturnType<typeof assemble>>

type Groups = ReturnType<typeof groupsOf>

type Group = Groups['all']

const minus = (after: number | undefined, before: number | undefined) =>
  after === undefined || before === undefined ? null : after - before

/** A group's rows, each side's median and P90 of the velocity and pressure error, and the change (variant minus unchanged); null where a side stands on fewer than {@link fewestRows} rows. */
const scoresOf = ({ rows, refusedByOneOnly, before, after }: Group) => {
  const side = (s: Group['before']) => ({
    velocity: s.velocity,
    pressure: s.pressure && { median: s.pressure.median, p90: s.pressure.p90 },
  })
  return {
    rows: { used: rows.used, notUsed: rows.notUsed, refusedByOneOnly },
    unchanged: side(before),
    variant: side(after),
    change: {
      velocity: {
        median: minus(after.velocity?.median, before.velocity?.median),
        p90: minus(after.velocity?.p90, before.velocity?.p90),
      },
      pressure: {
        median: minus(after.pressure?.median, before.pressure?.median),
        p90: minus(after.pressure?.p90, before.pressure?.p90),
      },
    },
  }
}

/** Whether the pressure median or P90 of all rows is above the unchanged model's, false where either is not printed. */
function pressureWorse({ before, after }: Group) {
  if (!before.pressure || !after.pressure) return false
  return after.pressure.median > before.pressure.median || after.pressure.p90 > before.pressure.p90
}

/** Why a variant is dropped: each check it failed, `refuses` where it refuses a row or a charge probe of a row `unchanged` probes (`refusedProbe`), then `undecided` where `maker-tested` or `independent` has no numbers, `noGain`, `elasticity` and `pressure` by the rule of {@link protocol}; kept without a reason. */
export function reasonsOf(checks: Checks, groups: Groups, refusedProbe: boolean) {
  const reasons: string[] = checkNames.filter((c) => checks[c].failed > 0)
  // a refused row leaves the pairs of both sides, so refusing the worst rows would otherwise read as a gain
  if (groups.all.refusedByOneOnly.after > 0 || refusedProbe) reasons.push('refuses')
  const gain = classesGain(groups.bySourceClass)
  if (gain === null) reasons.push('undecided')
  else if (!gain) reasons.push('noGain')
  if (!keepsElasticity(groups.all.before.elasticity, groups.all.after.elasticity)) reasons.push('elasticity')
  if (pressureWorse(groups.all)) reasons.push('pressure')
  return reasons
}

/** A variant beside the unchanged model on the rows both use: kept or dropped and why, its checks, and its scores over all rows and per source class. */
function variantOf(model: string, unchanged: Assembled, own: Assembled | null) {
  if (!own) return { model, kept: false, reasons: ['failed'] }
  const groups = groupsOf(pairOutcomes(unchanged.scored, own.scored))
  const refusedProbe = [...unchanged.probed].some((index) => !own.probed.has(index))
  const reasons = reasonsOf(own.checks, groups, refusedProbe)
  return {
    model,
    kept: reasons.length === 0,
    reasons,
    checks: own.checks,
    all: scoresOf(groups.all),
    bySourceClass: Object.fromEntries(Object.entries(groups.bySourceClass).map(([c, g]) => [c, scoresOf(g)])),
  }
}

/** What the harness reads: the rows, the records roots, the variant modules and the most worker threads. */
export interface HarnessOptions {
  rows: string
  records: readonly string[]
  models: readonly string[]
  threads?: number | undefined
}

/** Each variant of `models` and the unchanged model scored by the folds of {@link scoreSource} on worker threads, and each variant kept or dropped by {@link reasonsOf}; aggregates only, naming no row, source or cartridge. A `Refusal` without a source to hold out, or where the unchanged model fails in a fold. */
export async function harness({ rows, records, models, threads = availableParallelism() }: HarnessOptions) {
  // fails fast on a module that is no file or cannot be loaded, before any worker starts
  for (const spec of models) await loadModel(spec)
  const sources = sourcesOf(readRows(rows).rows)
  if (sources.length < 2)
    throw new Refusal(`the training rows need 2 stated sources or more, they have ${sources.length}`)
  const specs = [builtInName, ...models]
  const jobs = specs.flatMap((model) => sources.map((source) => ({ model, source })))
  const results = await runPool(jobs, { rows, records }, threads)
  const [unchanged, ...variants] = specs.map((_, m) =>
    assemble(results.slice(m * sources.length, (m + 1) * sources.length)),
  )
  if (!unchanged) throw new Refusal(`the unchanged model ${builtInName} failed in a fold`)
  return {
    notice: 'simulation, not load data',
    protocol,
    sources: sources.length,
    unchanged: { model: builtInName, checks: unchanged.checks },
    variants: models.map((model, m) => variantOf(model, unchanged, variants[m] ?? null)),
  }
}

if (import.meta.main) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      rows: { type: 'string' },
      records: { type: 'string', multiple: true },
      log: { type: 'string' },
      threads: { type: 'string' },
    },
  })
  const threads = values.threads === undefined ? undefined : Number(values.threads)
  if (
    !values.rows ||
    !values.log ||
    positionals.length === 0 ||
    (threads !== undefined && !(Number.isInteger(threads) && threads > 0))
  ) {
    console.error(
      'usage: harness.mts --rows <rows.csv|folder> [--records <dir>]... --log <new file> [--threads <n>] <model module>...',
    )
    process.exit(2)
  }
  if (existsSync(values.log)) {
    console.error(`the log ${values.log} exists; an earlier search log is never overwritten`)
    process.exit(2)
  }
  const result = await harness({ rows: values.rows, records: values.records ?? [], models: positionals, threads })
  const text = `${JSON.stringify(result, null, 2)}\n`
  // printed first, so a log path that cannot be written loses no result
  process.stdout.write(text)
  // flag wx: an earlier search log is the record of what was tried, never overwritten
  writeFileSync(values.log, text, { flag: 'wx' })
}
