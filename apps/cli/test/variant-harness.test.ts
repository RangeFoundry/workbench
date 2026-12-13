import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { availableParallelism, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { interior } from '@rangefoundry/ballistics'
import { beforeAll, describe, expect, it } from 'vitest'
import {
  chargeProbes,
  compared,
  failedChecks,
  fallingSteps,
  grouped,
  type LogEntry,
  pressureCovered,
  readLog,
  search,
  validate,
  validationRun,
} from '../scripts/variant-harness.mts'
import { variant as factor } from '../scripts/variants/cartridge-burn-factor.mts'
import { type InteriorModel, type Outcome, outcomes, predict } from '../src/evaluate.ts'
import { freeRuns } from '../src/free-run.ts'
import { isUsed } from '../src/metrics.ts'
import type { Records } from '../src/records.ts'
import type { Row, SourceClass } from '../src/rows.ts'
import { powderHalfOf } from '../src/split.ts'
import { fixtureRoot, recordRoots, records } from './fixture.ts'

const fp40 = 'fixture-powder-fp40'
const fp30 = 'fixture-powder-fp30'
const found = records.powders.get(fp40)
if (!found?.interior?.resistance) throw new Error(`${fp40} has no bore-resistance law`)
const record = found
const law = found.interior
const resistance = found.interior.resistance

/** The fixture records with fp40's law given an engraving of 0.9 of the start pressure and its burn coefficient times `k`. */
function truth(k = 1): Records {
  return {
    ...records,
    powders: new Map(records.powders).set(fp40, {
      ...record,
      interior: {
        ...law,
        resistance: { ...resistance, engraving: 0.9 },
        vivacity: { ...law.vivacity, value: law.vivacity.value * k },
      },
    }),
  }
}

const planted = truth()

/** The planted records with the ramp at the jump laid over each load, as the rows are printed. */
const rampTruth: Records = { ...planted, freeRun: freeRuns.ramp }

/** Two sources per class, named so the test can look for them in the log. */
const sources: [string, SourceClass][] = [
  ['source-alpha', 'maker-tested'],
  ['source-bravo', 'maker-tested'],
  ['source-charlie', 'independent'],
  ['source-delta', 'independent'],
]

/** Each of `by` prints `powder` at `charges` in each cartridge at the COAL given (undefined: the record's), with the velocity `model` gives on `truthRecords`. */
function printed(
  cartridges: [string, number | undefined][],
  model: InteriorModel,
  truthRecords = planted,
  { powder = fp40, by = sources, charges = [2.0, 2.2, 2.4, 2.6] } = {},
): Row[] {
  return by.flatMap(([table, sourceClass]) =>
    cartridges.flatMap(([cartridge, coal]) =>
      charges.map((charge) => {
        const row: Row = {
          line: 0,
          cartridge,
          bullet: 'fixture-bullet-168',
          powder,
          charge,
          velocity: 0,
          barrel: 600,
          ...(coal !== undefined && { coal }),
          table,
          sourceClass,
        }
        const p = predict(row, truthRecords, model)
        if (!('velocity' in p)) throw new Error(`no velocity for ${cartridge} at ${charge} g`)
        return { ...row, velocity: p.velocity, pressure: p.pressure / 1e5 }
      }),
    ),
  )
}

/** Training cartridges seated 3 to 5 mm short of L6, each with its own jump (about 1.0, 3.0 and 1.6 mm). */
const training: [string, number][] = [
  ['30-br', 54],
  ['308-win', 68.12],
  ['30-06-spring', 79.84],
]

const variants = join(import.meta.dirname, '../scripts/variants')
const modules = {
  rampAtJump: join(variants, 'free-run-ramp-at-jump.mts'),
  startForce: join(variants, 'free-run-start-force.mts'),
  neckFriction: join(variants, 'free-run-neck-friction.mts'),
  factor: join(variants, 'cartridge-burn-factor.mts'),
  energyBroken: fileURLToPath(new URL('./fixtures/variant-energy-broken.mjs', import.meta.url)),
  negativePressure: fileURLToPath(new URL('./fixtures/variant-negative-pressure.mjs', import.meta.url)),
  throwing: fileURLToPath(new URL('./fixtures/variant-throwing.mjs', import.meta.url)),
  spy: fileURLToPath(new URL('./fixtures/variant-spy.mjs', import.meta.url)),
  falling: fileURLToPath(new URL('./fixtures/variant-falling.mjs', import.meta.url)),
}

/** The CSV text of `rows`. */
const csv = (rows: readonly Row[]) =>
  [
    'cartridge,bullet,powder,charge_g,velocity_ms,pressure_bar,barrel_mm,coal_mm,table,source_class',
    ...rows.map((r) =>
      [
        r.cartridge,
        r.bullet,
        r.powder,
        r.charge,
        r.velocity,
        r.pressure,
        r.barrel,
        r.coal,
        r.table,
        r.sourceClass,
      ].join(','),
    ),
  ].join('\n')

// two charges keep the search, ten modules each refitted once per source, near half the time of four; the falling fixture falls from 2.4 to 2.6 g
const charges = [2.4, 2.6]

// validation (308-match) and test (307-win) rows whose velocities no model gives: the search must not score them
const unreachable = printed(
  [
    ['308-match', undefined],
    ['307-win', undefined],
  ],
  interior,
  rampTruth,
  { charges },
).map((r) => ({ ...r, velocity: r.velocity * 3 }))
// a source alone prints fp30: held out, its powder has no fit, so none of its rows is scored
const lone: [string, SourceClass][] = [['source-echo', 'maker-tested']]
const searched = [
  ...printed(training, interior, rampTruth, { charges }),
  ...printed(training, interior, rampTruth, { powder: fp30, by: lone, charges }),
  ...unreachable,
]

/** The entry of the module `key` of a search's entries, which follow the baseline in the order of {@link modules}. */
const entryOf = (entries: readonly LogEntry[], key: keyof typeof modules) =>
  entries[Object.keys(modules).indexOf(key) + 1]

/** The change of the median velocity error of `entry` on `c`, NaN without one. */
function medianChange(entry: LogEntry | undefined, c: 'maker-tested' | 'independent') {
  const g = entry?.change?.bySourceClass[c]
  return (g?.after.velocity?.median ?? Number.NaN) - (g?.before.velocity?.median ?? Number.NaN)
}

/** The record roots of {@link planted}: a copy of the fixture root with fp40's engraving at 0.9. */
function plantedRoots() {
  const root = mkdtempSync(join(tmpdir(), 'cli-records-'))
  cpSync(fixtureRoot, root, { recursive: true })
  const path = join(root, `powders/${fp40}.json`)
  const powder = JSON.parse(readFileSync(path, 'utf8'))
  powder.interior.resistance.engraving = 0.9
  writeFileSync(path, JSON.stringify(powder))
  return recordRoots.map((r) => (r === fixtureRoot ? root : r))
}

/** {@link searched} and {@link planted} in files in `dir`, which worker threads read. */
function searchedFiles(dir: string) {
  const rows = join(dir, 'rows.csv')
  writeFileSync(rows, csv(searched))
  return { paths: { rows, records: plantedRoots() } }
}

describe('the variant harness on rows printed by the free run with the ramp at the jump', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cli-harness-'))
  const log = join(dir, 'search-log.json')
  let entries: LogEntry[] = []

  // the baseline and nine modules, each refitted per held-out source, on worker threads, which coverage does not slow
  beforeAll(async () => {
    entries = (await search(searchedFiles(dir), Object.values(modules), availableParallelism(), log)).entries
  }, 900_000)

  it('scores the training rows only, keeps the ramp at the jump against the baseline, and runs each variant', async () => {
    // 3 cartridges, 2 charges, 4 sources of fp40: no validation or test row, no row of the lone fp30 source
    expect(entries[0]).toMatchObject({
      outcome: 'baseline',
      reasons: [],
      sources: 5,
      scores: { overall: { rows: 24 } },
    })
    const ramp = entryOf(entries, 'rampAtJump')
    expect(ramp).toMatchObject({ outcome: 'kept', reasons: [] })
    for (const c of ['maker-tested', 'independent'] as const) expect(medianChange(ramp, c)).toBeLessThan(-0.001)
    for (const key of ['startForce', 'neckFriction', 'factor'] as const)
      expect(entryOf(entries, key)?.outcome).toMatch(/^(kept|dropped)$/)
    expect(entryOf(entries, 'factor')?.fits).toMatchObject({ cartridges: { median: 0, min: 0, max: 0 } })
  })

  it('runs a module on the training rows only', async () => {
    // the spy notes the cartridges in the thread it runs in, so this search runs in this one
    await search({ values: { rows: searched, records: planted } }, [modules.spy], 0)
    const { seen }: { seen: Set<string> } = await import(modules.spy)
    expect([...seen].toSorted()).toEqual(training.map(([c]) => c).toSorted())
  }, 300_000)

  it('drops a variant that breaks a physical check, and logs a failing one without its message', () => {
    expect(entryOf(entries, 'energyBroken')).toMatchObject({ outcome: 'dropped' })
    expect(entryOf(entries, 'energyBroken')?.reasons).toContain('energyBalance')
    expect(entryOf(entries, 'negativePressure')?.reasons).toContain('negativePressure')
    expect(entryOf(entries, 'negativePressure')?.reasons).not.toContain('energyBalance')
    expect(entryOf(entries, 'falling')?.reasons).toContain('velocityFallsWithCharge')
    expect(entryOf(entries, 'throwing')).toMatchObject({ outcome: 'failed', reasons: ['moduleError'] })
    const text = readFileSync(log, 'utf8')
    for (const name of [...[...sources, ...lone].map(([s]) => s), ...training.map(([c]) => c), fp40, fp30])
      expect(text).not.toContain(name)
  })

  it('validates a finalist once, and no variant the search dropped', async () => {
    const validation = printed([['308-match', undefined]], interior, rampTruth)
    const data = { values: { rows: [...searched, ...validation], records: planted } }
    await expect(validate(data, modules.energyBroken, 0, log)).rejects.toThrow('did not keep')
    const first = await validate(data, modules.rampAtJump, 0, log)
    expect(first.entry.outcome).toMatch(/^(accepted|rejected)$/)
    // the 24 rows of 308-match, 8 searched and 16 added; no row of the test cartridge 307-win
    expect(first.entry.scores?.overall.rows).toBe(24)
    await expect(validate(data, modules.rampAtJump, 0, log)).rejects.toThrow('at most once per finalist')
    const validated = readLog(log).entries.filter((e) => e.stage === 'validation')
    expect(validated.map((e) => e.outcome)).toEqual(['started', first.entry.outcome])
  }, 300_000)
})

describe('the variant harness on worker threads', () => {
  it('gives the entries of a run in this thread', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cli-harness-'))
    const rows = join(dir, 'rows.csv')
    writeFileSync(rows, csv(printed(training, interior, records, { charges })))
    const data = { paths: { rows, records: recordRoots } }
    const [inThread, onWorkers] = [
      await search(data, [modules.rampAtJump], 0),
      await search(data, [modules.rampAtJump], 2),
    ]
    for (const run of [inThread, onWorkers])
      expect(run.entries).toMatchObject([
        { id: 'm3', outcome: 'baseline', reasons: [], sources: 4, scores: { overall: { rows: 24 } } },
        { module: 'free-run-ramp-at-jump.mts', part: 'free-run', sources: 4, scores: { overall: { rows: 24 } } },
      ])
  }, 300_000)
})

/** Five used rows printing 1000 bar at a model peak pressure of `bar`. */
const pressured = (bar: number) =>
  Array.from(
    { length: 5 },
    (_, i): Outcome => ({
      index: i,
      row: { line: 0, cartridge: 'c', bullet: 'b', powder: 'p', charge: 2 + i / 10, velocity: 800, pressure: 1000 },
      split: 'validation',
      family: 'f',
      construction: 'unspecified',
      prediction: { velocity: 800, pressure: bar * 1e5 },
    }),
  )

describe('pressureCovered', () => {
  it('holds while the held-out pressure P90 stays within the label of 83.9 % and requires at least 5 pressure rows', () => {
    expect(pressureCovered(pressured(1800))).toBe(true)
    expect(pressureCovered(pressured(1900))).toBe(false)
    expect(pressureCovered(pressured(1800).slice(0, 4))).toBe(false)
    expect(pressureCovered([])).toBe(false)
  })
})

const ladderRow = (charge: number, velocity: number, table: string): Outcome => ({
  ...at(charge, velocity, table),
  row: { ...at(charge, velocity, table).row, velocity },
})

describe('grouped elasticity row gating', () => {
  it('returns null elasticityRatio when fewer than 5 rows form velocity ladders', () => {
    // 3 rows form one ladder + 2 singleton rows -> 5 used rows total, but only 3 rows in the ladder
    const mixed: Outcome[] = [
      ladderRow(2.0, 800, 'a'),
      ladderRow(2.2, 820, 'a'),
      ladderRow(2.4, 840, 'a'),
      ladderRow(2.0, 800, 'b'),
      ladderRow(2.0, 800, 'c'),
    ]
    expect(grouped(mixed).overall.rows).toBe(5)
    expect(grouped(mixed).overall.elasticityRatio).toBeNull()
    const fiveInLadder: Outcome[] = [
      ladderRow(2.0, 800, 'a'),
      ladderRow(2.2, 820, 'a'),
      ladderRow(2.4, 840, 'a'),
      ladderRow(2.6, 860, 'a'),
      ladderRow(2.8, 880, 'a'),
    ]
    expect(grouped(fiveInLadder).overall.elasticityRatio).toBeCloseTo(1, 6)
  })
})

/** `n` rows of 308-win printed at 1.1 times fp40's burn coefficient, as used training outcomes under the record coefficient. */
const kept = (n: number) => {
  const rows = printed([['308-win', 68.12]], interior, truth(1.1)).slice(0, 16)
  const more = Array.from({ length: n - rows.length }, (_, i) => ({ ...rows[i % rows.length], line: i }) as Row)
  return outcomes([...rows, ...more], planted, interior, ['training'])
}

// its fits run in this thread, which shares the cores with the fit threads of the other files
describe('the burn factor per cartridge', { timeout: 120_000 }, () => {
  it('fits a factor from 30 rows on, and logs no median, least or largest factor of fewer than 5 cartridges', () => {
    const fold = factor.fit?.(kept(30), planted)
    expect(fold?.summary).toMatchObject({ cartridges: 1, median: null, least: null, largest: null })
    expect(factor.fit?.(kept(29), planted).summary.cartridges).toBe(0)
  })

  it('is validated on the powder split: fitted on the fit powders, scored on the held ones of the validation split only', () => {
    expect([powderHalfOf(fp30), powderHalfOf(fp40)]).toEqual(['fit', 'held'])
    const match: [string, number | undefined][] = [['308-match', undefined]]
    const rows = [
      ...printed(training, interior),
      ...printed(match, interior, truth(1.1), { powder: fp30 }),
      ...printed(match, interior, truth(1.1)),
    ]
    const run = validationRun(factor, rows, planted, true)
    // the 16 fp40 rows of 308-match, at their positions among the 32 validation rows (fp30 first)
    expect(run.scored.map((o) => o.index)).toEqual(Array.from({ length: 16 }, (_, i) => 16 + i))
    expect(run.scored.every((o) => o.row.powder === fp40)).toBe(true)
    expect(
      validationRun({ part: 'baseline', parameters: {}, interior }, rows, planted, true).scored.map((o) => o.index),
    ).toEqual(Array.from({ length: 16 }, (_, i) => 16 + i))
  })
})

/** A used outcome of one ladder of `table` at `charge` g with a model velocity `velocity`. */
const at = (charge: number, velocity: number, table = 'a'): Outcome => ({
  index: 0,
  row: { line: 0, cartridge: 'c', bullet: 'b', powder: 'p', charge, velocity: 800, barrel: 600, table },
  split: 'training',
  family: 'f',
  construction: 'unspecified',
  prediction: { velocity, pressure: 3e8 },
})

/** Core, its velocity changed by `off` on a charge off the 0.01 g grid of the printed rows, as a charge probe's is. */
const offGrid =
  (off: (velocity: number) => number): InteriorModel =>
  (load, options) => {
    const r = interior(load, options)
    const grams = load.charge * 1e3
    const onGrid = Math.abs(grams * 100 - Math.round(grams * 100)) < 1e-6
    return onGrid || !r.valid ? r : { ...r, muzzleVelocity: off(r.muzzleVelocity) }
  }

describe('the charge probe', () => {
  const rows = printed([['308-win', 68.12]], interior, planted, { charges })
  const run = (model: InteriorModel) => {
    const scored = outcomes(rows, planted, model, ['training'])
    const tally = { runs: 0, energyBalance: 0, negativePressure: 0, velocityFallsWithCharge: 0 }
    return { tally, falls: fallingSteps(scored), probes: chargeProbes(scored, planted, model) }
  }

  it('fails velocityFallsWithCharge where a probe at 1.02 times the charge falls, or refuses one the unchanged model runs', () => {
    const base = run(interior)
    expect(base.probes).toHaveLength(8)
    expect(failedChecks(base)).toEqual([])
    expect(failedChecks(run(offGrid((v) => v * 0.9)), base)).toEqual(['velocityFallsWithCharge'])
    expect(failedChecks(run(offGrid(() => Number.NaN)), base)).toEqual(['velocityFallsWithCharge'])
  })
})

describe('fallingSteps', () => {
  it('lists each step to a larger charge of one ladder whose model velocity falls', () => {
    expect(fallingSteps([at(2.2, 790), at(2.0, 800), at(2.4, 810), at(2.6, 805)])).toHaveLength(2)
    // another source's rows are another ladder, and a repeated charge is no step
    expect(fallingSteps([at(2.0, 800), at(2.2, 790, 'b'), at(2.0, 795)])).toEqual([])
  })
})

/** Five used rows of `sourceClass` printing 1000 m/s at a model velocity error of `error`, indices from `from`; `refused` rows not run. */
const classRows = (sourceClass: SourceClass, error: number, from: number, refused = 0) =>
  Array.from(
    { length: 5 },
    (_, i): Outcome => ({
      index: from + i,
      row: { line: 0, cartridge: 'c', bullet: 'b', powder: 'p', charge: 2 + i / 10, velocity: 1000, sourceClass },
      split: 'validation',
      family: 'f',
      construction: 'unspecified',
      prediction: i < refused ? { reason: 'modelRefused' } : { velocity: 1000 * (1 + error), pressure: 3e8 },
    }),
  )

/** `rows` printing 3000 bar, the used ones at a model peak pressure of `bar`. */
const atBar = (rows: readonly Outcome[], bar: number) =>
  rows.map((o) => ({
    ...o,
    row: { ...o.row, pressure: 3000 },
    prediction: isUsed(o) ? { ...o.prediction, pressure: bar * 1e5 } : o.prediction,
  }))

/** `rows` each of its own source, so that the pressure bound has its 9 sources. */
const sourced = (rows: readonly Outcome[]) => rows.map((o) => ({ ...o, row: { ...o.row, table: `t${o.index}` } }))

describe('compared', () => {
  const base = [...classRows('maker-tested', 0.02, 0), ...classRows('independent', 0.02, 5)]

  it('counts a gain from a median 0.1 percentage points lower on both classes, P90 not higher', () => {
    const better = [...classRows('maker-tested', 0.0185, 0), ...classRows('independent', 0.0185, 5)]
    expect(compared(base, better, true).reasons).toEqual([])
    const slight = [...classRows('maker-tested', 0.0195, 0), ...classRows('independent', 0.0185, 5)]
    expect(compared(base, slight, true).reasons).toEqual(['noGain:maker-tested'])
  })

  it('judges a single class in the search only, and drops a variant that alone refuses a row', () => {
    const makerOnly = classRows('maker-tested', 0.02, 0)
    const better = classRows('maker-tested', 0.0185, 0)
    expect(compared(makerOnly, better, false)).toMatchObject({ reasons: [], notes: ['notJudged:independent'] })
    expect(compared(makerOnly, better, true).reasons).toEqual(['tooFewRows:independent'])
    const refusing = [...classRows('maker-tested', 0.0185, 0, 1), ...classRows('independent', 0.0185, 5)]
    const r = compared(base, refusing, true)
    expect(r.change.all.refusedByOneOnly).toEqual({ before: 0, after: 1 })
    expect(r.reasons).toContain('refusesRows')
  })

  it("drops a variant whose pressure median or P90 of all rows is above the baseline's: the pressure clause", () => {
    const better = [...classRows('maker-tested', 0.0185, 0), ...classRows('independent', 0.0185, 5)]
    expect(compared(atBar(base, 3030), atBar(better, 3030), true).reasons).toEqual([])
    expect(compared(atBar(base, 3030), atBar(better, 3060), true).reasons).toEqual(['pressure'])
  })

  it("drops a variant whose one-sided pressure bound is above the baseline's, though its pressure errors are lower", () => {
    const better = [...classRows('maker-tested', 0.0185, 0), ...classRows('independent', 0.0185, 5)]
    const r = compared(sourced(atBar(base, 3300)), sourced(atBar(better, 2730)), true)
    expect(r.change.pressureBound.before).toBeCloseTo(3000 / 3300 - 1)
    expect(r.change.pressureBound.after).toBeCloseTo(3000 / 2730 - 1)
    expect(r.reasons).toEqual(['pressureBound'])
    expect(compared(sourced(atBar(base, 3300)), sourced(atBar(better, 3300)), true).reasons).toEqual([])
  })
})
