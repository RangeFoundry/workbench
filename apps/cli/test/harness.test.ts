import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { interior } from '@rangefoundry/ballistics'
import { describe, expect, it } from 'vitest'
import { harness, reasonsOf, scoreSource } from '../scripts/harness.mts'
import { loadModel } from '../src/model.ts'
import { readRows, type SourceClass } from '../src/rows.ts'
import { recordRoots, records, rowsCsv, type Spec, writeRows } from './fixture.ts'

const fixture = (name: string) => join(import.meta.dirname, 'fixtures', name)

const ladder = (table: string, sourceClass: SourceClass, loads: readonly (readonly [string, number])[]): Spec[] =>
  loads.map(([cartridge, charge]) => ({ cartridge, charge, velocity: 0, pressure: 0, table, sourceClass }))

// 30-br, 308-win and 30-06-spring are training cartridges, 308-match a validation one
const specs: Spec[] = [
  ...ladder('table-a', 'maker-tested', [
    ['30-br', 2.0],
    ['30-br', 2.2],
    ['30-br', 2.4],
    ['308-win', 2.1],
    ['308-win', 2.3],
    ['308-win', 2.5],
  ]),
  ...ladder('table-b', 'maker-tested', [
    ['30-06-spring', 2.2],
    ['30-06-spring', 2.4],
    ['30-06-spring', 2.6],
    ['30-br', 2.1],
    ['30-br', 2.3],
    ['30-br', 2.5],
  ]),
  ...ladder('table-c', 'independent', [
    ['308-win', 2.0],
    ['308-win', 2.2],
    ['308-win', 2.4],
    ['30-06-spring', 2.3],
    ['30-06-spring', 2.5],
  ]),
  ...ladder('table-d', 'independent', [
    ['30-br', 2.05],
    ['30-br', 2.25],
    ['30-br', 2.45],
    ['308-win', 2.15],
    ['308-win', 2.35],
  ]),
  // a source whose powder no other source names: no fit without it has a value for it
  ...ladder('table-e', 'maker-tested', [
    ['30-br', 2.2],
    ['30-br', 2.4],
  ]).map((s) => ({ ...s, powder: 'fixture-powder-sp20' })),
  // read by no fold: a validation row and a training row without a source, both far off
  { cartridge: '308-match', charge: 2.2, velocity: 0.5, table: 'table-a', sourceClass: 'maker-tested' },
  { cartridge: '30-br', charge: 2.2, velocity: 0.5, sourceClass: 'maker-tested' },
]

const truth = await loadModel(fixture('gamma-model.mjs'))
const rows = writeRows(rowsCsv(specs, records, truth.interior))

const variants = [
  'gamma-model.mjs',
  'worse-model.mjs',
  'inverse-charge-model.mjs',
  'negative-pressure-model.mjs',
  'refusing-heavy-model.mjs',
  'refusing-probe-model.mjs',
  'undefined-result-model.mjs',
]
const result = await harness({ rows, records: recordRoots, models: ['m3', ...variants.map(fixture)], threads: 4 })
const byName = (name: string) => result.variants.find((v) => v.model.endsWith(name))

describe('harness', () => {
  it('scores the training rows of each stated source by a fit on the other sources, alone', () => {
    expect(result.sources).toBe(5)
    const all = byName('gamma-model.mjs')?.all
    // the 24 rows of the five sources; neither the validation row nor the row without a source
    expect(all?.rows.used).toBe(22)
    expect(all?.rows.notUsed).toEqual({ noPowderModel: 2 })
  })

  it('keeps the variant the rows were printed by, which beats the unchanged model on both classes', () => {
    const gamma = byName('gamma-model.mjs')
    expect(gamma).toMatchObject({ kept: true, reasons: [] })
    for (const c of ['maker-tested', 'independent']) {
      const scores = gamma?.bySourceClass?.[c]
      expect(scores?.variant.velocity?.median).toBeLessThan(1e-4)
      expect(scores?.change.velocity.median).toBeLessThanOrEqual(-0.001)
    }
  })

  it('drops the unchanged model as a variant for no gain', () => {
    expect(byName('m3')).toMatchObject({ kept: false, reasons: ['noGain'] })
    expect(byName('m3')?.all?.change.velocity.median).toBe(0)
  })

  it('passes every check on the unchanged model', () => {
    for (const c of Object.values(result.unchanged.checks)) {
      expect(c.runs).toBeGreaterThan(0)
      expect(c.failed).toBe(0)
    }
  })

  it('refuses a velocity that breaks the energy balance, falls with more charge, or a negative pressure', () => {
    expect(byName('worse-model.mjs')?.reasons).toContain('energyBalance')
    expect(byName('inverse-charge-model.mjs')?.reasons).toContain('velocityFallsWithCharge')
    expect(byName('negative-pressure-model.mjs')?.reasons).toContain('negativePressure')
    for (const name of ['worse-model.mjs', 'inverse-charge-model.mjs', 'negative-pressure-model.mjs'])
      expect(byName(name)?.kept).toBe(false)
  })

  it('names no row, source or cartridge', () => {
    const text = JSON.stringify(result)
    for (const id of ['table-', '30-br', '308-win', '30-06-spring', '308-match', 'fixture-powder', 'fixture-bullet'])
      expect(text).not.toContain(id)
  })
})

const passed = {
  energyBalance: { runs: 1, failed: 0 },
  velocityFallsWithCharge: { runs: 1, failed: 0 },
  negativePressure: { runs: 1, failed: 0 },
}

const group = (before: number, after: number) => ({
  before: { velocity: { median: before, p90: before }, pressure: null, elasticity: null },
  after: { velocity: { median: after, p90: after }, pressure: null, elasticity: null },
})

/** A gain of 1 percentage point on all rows and `maker-tested`, and the median velocity error of `independent` from 2 % to `independent`. */
const groups = (independent: number) =>
  ({
    all: { ...group(0.02, 0.01), refusedByOneOnly: { before: 0, after: 0 } },
    bySourceClass: { 'maker-tested': group(0.02, 0.01), independent: group(0.02, independent) },
  }) as unknown as Parameters<typeof reasonsOf>[1]

describe('harness, a variant that refuses or breaks', () => {
  it('drops a variant that refuses rows the unchanged model runs, though it is exact on the rest', () => {
    const refusing = byName('refusing-heavy-model.mjs')
    expect(refusing?.kept).toBe(false)
    expect(refusing?.reasons).toContain('refuses')
  })

  it('drops a variant that refuses only charge probes of rows the unchanged model probes', () => {
    const refusing = byName('refusing-probe-model.mjs')
    expect(refusing?.all?.rows.refusedByOneOnly.after).toBe(0)
    expect(refusing).toMatchObject({ kept: false, reasons: ['refuses'] })
  })

  it('drops a variant that gives no result as failed and scores the others', () => {
    expect(byName('undefined-result-model.mjs')).toEqual({
      model: fixture('undefined-result-model.mjs'),
      kept: false,
      reasons: ['failed'],
    })
    expect(byName('gamma-model.mjs')?.kept).toBe(true)
  })
})

describe('scoreSource', () => {
  it('fits without the held-out source, so a powder only it names has no value', () => {
    const fold = scoreSource(readRows(rows).rows, records, interior, 'table-e')
    expect(fold.scored.map((o) => o.prediction)).toEqual([{ reason: 'noPowderModel' }, { reason: 'noPowderModel' }])
  })
})

describe('reasonsOf', () => {
  it('counts a gain only where it holds on maker-tested and on independent', () => {
    expect(reasonsOf(passed, groups(0.0195), false)).toEqual(['noGain'])
    expect(reasonsOf(passed, groups(0.019), false)).toEqual([])
  })
})

describe('harness.mts', () => {
  it('writes the search log of every variant and never overwrites one', () => {
    const log = join(mkdtempSync(join(tmpdir(), 'cli-harness-')), 'log.json')
    const run = () =>
      execFileSync(
        process.execPath,
        [
          join(import.meta.dirname, '../scripts/harness.mts'),
          '--rows',
          rows,
          ...recordRoots.flatMap((r) => ['--records', r]),
          '--log',
          log,
          'm3',
        ],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
      )
    const printed = run()
    const written = readFileSync(log, 'utf8')
    expect(written).toBe(printed)
    expect(JSON.parse(written).variants).toMatchObject([{ model: 'm3', kept: false, reasons: ['noGain'] }])
    writeFileSync(log, 'earlier search')
    expect(run).toThrow(expect.objectContaining({ status: 2 }))
    expect(readFileSync(log, 'utf8')).toBe('earlier search')
  })
})
