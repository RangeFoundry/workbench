import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Ajv2020 } from 'ajv/dist/2020.js'
import { describe, expect, it, vi } from 'vitest'
import { compare, verify } from '../src/commands.ts'
import { DataError } from '../src/errors.ts'
import type { Outcome } from '../src/evaluate.ts'
import { metricsOf } from '../src/metrics.ts'
import { compareTable, verifyTable } from '../src/report.ts'
import { result, type VerifyResult } from '../src/result.ts'
import { parseRows } from '../src/rows.ts'
import { tailRule } from '../src/validation-splits.ts'
import { fp40, planted, sp20 } from './fit-rows.ts'
import { recordRoots, rowsCsv, type Spec, writeRows } from './fixture.ts'

vi.mock('@rangefoundry/catalog-files', async (original) =>
  (await import('./records-memo.ts')).memoRecords(
    await original<typeof import('@rangefoundry/catalog-files')>(),
  ),
)

const ajv = new Ajv2020({ allErrors: true, strict: false })
const validateSchema = ajv.compile(
  JSON.parse(readFileSync(join(import.meta.dirname, '../schema/result.schema.json'), 'utf8')),
)

const bullet357 = 'hammer-355-9mm-cal-137gr-jack-hammer'
const bullet44 = 'cutting-edge-m-429-210-50ct'

const rowOutcome = (printed: number, model: number): Outcome => ({
  index: 0,
  row: { line: 1, cartridge: '308-match', bullet: 'b', powder: 'p', charge: 2, velocity: printed },
  split: 'validation',
  family: 'double/extruded',
  construction: 'cup-and-core',
  prediction: { velocity: model, pressure: 3e8 },
})

describe('interval PIT decile histogram', () => {
  it('places standardized residuals in their normal decile bins and handles zero half width', () => {
    // halfWidth 0.1 gives sigma = 1000 * 0.1 / 1.6448536269514722 = 60.79568 m/s
    const m = metricsOf(
      [
        rowOutcome(900, 1000),
        rowOutcome(1000, 1000),
        rowOutcome(1030, 1000),
        rowOutcome(1100, 1000),
      ],
      0.1,
    )
    expect(m.interval?.coverage).toBe(1)
    expect(m.interval?.pit).toEqual([0.25, 0, 0, 0, 0, 0.25, 0.25, 0, 0, 0.25])

    const zero = metricsOf(
      [rowOutcome(990, 1000), rowOutcome(1000, 1000), rowOutcome(1010, 1000)],
      0,
    )
    expect(zero.interval?.pit).toEqual([1 / 3, 0, 0, 0, 0, 1 / 3, 0, 0, 0, 1 / 3])
  })
})

describe('tailRule', () => {
  it('separates top and bottom 10 % tails and handles heavy ties cleanly', () => {
    const linear = tailRule([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 'top')
    expect(linear?.threshold).toBeCloseTo(9.1, 12)
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].filter((x) => linear?.isHeld(x))).toEqual([10])

    const heavyTie = [...Array.from({ length: 19 }, () => 600), 660]
    const topTie = tailRule(heavyTie, 'top')
    expect(topTie?.threshold).toBe(600)
    expect(topTie?.strict).toBe(true)
    expect(heavyTie.filter((x) => topTie?.isHeld(x))).toEqual([660])

    expect(tailRule([600, 600, 600], 'bottom')).toBeNull()
  })
})

/** Synthetic rows spanning three stated sources, four bore diameters (7.62 to 10.59 mm), handgun and rifle barrels (150 to 700 mm) and wide charge ratios, across training and validation splits only. */
const multiSpecs: Spec[] = [
  { cartridge: '30-br', charge: 2.0, barrel: 500, velocity: 0.01, table: 'sourceA' },
  { cartridge: '30-br', charge: 2.2, barrel: 550, velocity: -0.02, table: 'sourceA' },
  { cartridge: '308-win', charge: 2.0, barrel: 600, velocity: 0.02, table: 'sourceB' },
  { cartridge: '308-win', charge: 2.4, barrel: 620, velocity: -0.03, table: 'sourceB' },
  { cartridge: '30-06-spring', charge: 2.2, barrel: 650, velocity: 0.03, table: 'sourceC' },
  { cartridge: '30-06-spring', charge: 2.6, barrel: 700, velocity: -0.04, table: 'sourceC' },
  {
    cartridge: '38-special',
    bullet: bullet357,
    charge: 0.6,
    barrel: 150,
    velocity: 0.05,
    table: 'sourceA',
  },
  {
    cartridge: '38-special',
    bullet: bullet357,
    charge: 0.65,
    barrel: 160,
    velocity: -0.06,
    table: 'sourceB',
  },
  {
    cartridge: '44-rem-mag',
    bullet: bullet44,
    charge: 0.9,
    barrel: 160,
    velocity: 0.04,
    table: 'sourceB',
  },
  {
    cartridge: '44-rem-mag',
    bullet: bullet44,
    charge: 1.0,
    barrel: 200,
    velocity: -0.05,
    table: 'sourceC',
  },
  { cartridge: '308-match', charge: 2.0, barrel: 500, velocity: 0.01, table: 'sourceA' },
  { cartridge: '308-match', charge: 2.4, barrel: 700, velocity: -0.02, table: 'sourceB' },
  { cartridge: '30-30-win', charge: 1.0, barrel: 550, velocity: 0.03, table: 'sourceC' },
  {
    cartridge: '357-magnum',
    bullet: bullet357,
    charge: 0.7,
    barrel: 150,
    velocity: -0.04,
    table: 'sourceA',
  },
  {
    cartridge: '44-s-w-special',
    bullet: bullet44,
    charge: 0.7,
    barrel: 160,
    velocity: 0.05,
    table: 'sourceC',
  },
]

const multiPath = writeRows(rowsCsv(multiSpecs))

/** Planted rows where sp20 appears in training only in sourceA at 500 mm, so holding out sourceA or the bottom barrel tail leaves sp20 without training rows (`noPowderModel`). */
const fitSpecs: Spec[] = [
  ...[2.0, 2.2, 2.4].map((charge) => ({
    cartridge: '30-br',
    powder: fp40,
    charge,
    barrel: 550,
    velocity: 0,
    table: 'sourceA',
  })),
  ...[2.0, 2.2, 2.4].map((charge) => ({
    cartridge: '308-win',
    powder: fp40,
    charge,
    barrel: 600,
    velocity: 0,
    table: 'sourceB',
  })),
  ...[2.0, 2.2, 2.4].map((charge) => ({
    cartridge: '30-br',
    powder: sp20,
    charge,
    barrel: 500,
    velocity: 0,
    table: 'sourceA',
  })),
  { cartridge: '308-match', powder: fp40, charge: 2.0, barrel: 550, velocity: 0, table: 'sourceA' },
  { cartridge: '308-match', powder: sp20, charge: 2.2, barrel: 500, velocity: 0, table: 'sourceA' },
  { cartridge: '308-match', powder: fp40, charge: 2.4, barrel: 600, velocity: 0, table: 'sourceB' },
]

const fitPath = writeRows(rowsCsv(fitSpecs, planted))

function expectExtrapolationAxes(extrap: NonNullable<VerifyResult['extrapolation']>) {
  expect(extrap.boreDiameter).toMatchObject({
    bottom: {
      threshold: expect.closeTo(7.62, 6),
      overall: { rows: { used: 3 } },
      interval: { trainingRows: 4 },
    },
    top: {
      threshold: expect.closeTo(10.59, 6),
      overall: { rows: { used: 1 } },
      interval: { trainingRows: 8 },
    },
  })
  expect(extrap.barrelLength).toMatchObject({
    bottom: { overall: { rows: { used: 1 } }, interval: { trainingRows: 9 } },
    top: { overall: { rows: { used: 1 } }, interval: { trainingRows: 9 } },
  })
  expect(extrap.chargeRatio.bottom?.overall.rows.used).toBeGreaterThan(0)
  expect(extrap.chargeRatio.top?.overall.rows.used).toBeGreaterThan(0)
}

describe('validation-only leave-one-source-out and blocked extrapolation splits', () => {
  it('reports LOSO without leaking source names and renders PIT and held-out splits in the table', async () => {
    const r = await verify({
      rows: multiPath,
      records: recordRoots,
      split: 'validation',
      final: false,
    })
    expect(validateSchema(r), JSON.stringify(validateSchema.errors)).toBe(true)
    expect(result.safeParse(r).success).toBe(true)
    expect(r.leaveOneSourceOut?.sources).toBe(3)
    expect(r.leaveOneSourceOut?.overall.rows).toEqual({ inSplit: 5, used: 5, notUsed: {} })
    expect(r.leaveOneSourceOut?.overall.velocity?.median).toBeCloseTo(0.03, 9)
    expect(r.leaveOneSourceOut?.overall.interval?.pit).toHaveLength(10)
    const table = verifyTable(r)
    expect(JSON.stringify(r)).not.toMatch(/source[ABC]/)
    expect(table).not.toMatch(/source[ABC]/)
    expect(table).toContain('interval PIT (deciles %):')
    expect(table).toContain('leave-one-source-out (3 sources)')
    if (!r.extrapolation) throw new Error('expected extrapolation splits')
    expectExtrapolationAxes(r.extrapolation)
  })

  it('renders strict cutoff operators in the table when a tie pushes the percentile to a bound', async () => {
    const tiedPath = writeRows(
      rowsCsv([
        ...Array.from({ length: 18 }, () => ({
          cartridge: '30-br',
          charge: 2.0,
          barrel: 600,
          velocity: 0.01,
        })),
        { cartridge: '308-match', charge: 2.0, barrel: 600, velocity: 0.01 },
        { cartridge: '308-match', charge: 2.0, barrel: 660, velocity: 0.02 },
      ]),
    )
    const r = await verify({
      rows: tiedPath,
      records: recordRoots,
      split: 'validation',
      final: false,
    })
    expect(r.extrapolation?.barrelLength.top).toMatchObject({
      threshold: 600,
      strict: true,
      overall: { rows: { used: 1 } },
      interval: { trainingRows: 18 },
    })
    expect(verifyTable(r)).toContain('barrel length top 10 % (> 600 mm)')
  })
})

describe('validation-only split isolation', () => {
  it('omits LOSO and extrapolation on training and test splits and ignores test rows', async () => {
    const train = await verify({
      rows: multiPath,
      records: recordRoots,
      split: 'training',
      final: false,
    })
    expect(train.leaveOneSourceOut).toBeUndefined()
    expect(train.extrapolation).toBeUndefined()
    expect(verifyTable(train)).not.toContain('held-out validation splits:')

    const withTest = writeRows(
      rowsCsv([
        ...multiSpecs,
        { cartridge: '307-win', charge: 3.0, barrel: 950, velocity: 0.25, table: 'testOnlySource' },
      ]),
    )
    const testRun = await verify({
      rows: withTest,
      records: recordRoots,
      split: 'test',
      final: true,
    })
    expect(testRun.leaveOneSourceOut).toBeUndefined()
    expect(testRun.extrapolation).toBeUndefined()

    const before = await verify({
      rows: multiPath,
      records: recordRoots,
      split: 'validation',
      final: false,
    })
    const after = await verify({
      rows: withTest,
      records: recordRoots,
      split: 'validation',
      final: false,
    })
    expect(after.leaveOneSourceOut).toEqual(before.leaveOneSourceOut)
    expect(after.extrapolation).toEqual(before.extrapolation)
    expect(JSON.stringify(after)).not.toContain('testOnlySource')
  })
})

describe('incomplete leave-one-source-out folds', () => {
  it('reports omitted source folds and their validation row count without naming sources', async () => {
    // training has only sourceA, so sourceB in validation is scored against sourceA while sourceA in validation cannot be held out
    const partialPath = writeRows(
      rowsCsv([
        { cartridge: '30-br', charge: 2.0, barrel: 600, velocity: 0.01, table: 'sourceA' },
        { cartridge: '30-br', charge: 2.2, barrel: 600, velocity: -0.02, table: 'sourceA' },
        { cartridge: '308-match', charge: 2.0, barrel: 600, velocity: 0.01, table: 'sourceA' },
        { cartridge: '308-match', charge: 2.2, barrel: 600, velocity: 0.02, table: 'sourceB' },
      ]),
    )
    const r = await verify({
      rows: partialPath,
      records: recordRoots,
      split: 'validation',
      final: false,
    })
    expect(validateSchema(r), JSON.stringify(validateSchema.errors)).toBe(true)
    expect(r.leaveOneSourceOut).toMatchObject({
      sources: 1,
      omitted: { sources: 1, rows: 1 },
      overall: { rows: { inSplit: 1, used: 1 } },
    })
    const table = verifyTable(r)
    expect(table).toContain('leave-one-source-out (1 source, 1 omitted: 1 row)')
    expect(JSON.stringify(r)).not.toMatch(/source[AB]/)
  })
})

const classedPath = writeRows(
  rowsCsv([
    {
      cartridge: '30-br',
      charge: 2.0,
      barrel: 600,
      velocity: 0.01,
      table: 's1',
      sourceClass: 'maker-tested',
    },
    {
      cartridge: '30-br',
      charge: 2.4,
      barrel: 600,
      velocity: -0.02,
      table: 's2',
      sourceClass: 'independent',
    },
    {
      cartridge: '308-match',
      charge: 2.0,
      barrel: 600,
      velocity: 0.01,
      table: 's1',
      sourceClass: 'maker-tested',
    },
    {
      cartridge: '308-match',
      charge: 2.2,
      barrel: 600,
      velocity: 0.03,
      table: 's2',
      sourceClass: 'independent',
    },
    { cartridge: '308-match', charge: 2.4, barrel: 600, velocity: 0.06, table: 's3' },
  ]),
)

describe('source classes', () => {
  it('reports verify, leave-one-source-out and extrapolation per source class and rejects bad values', async () => {
    expect(() =>
      parseRows(
        'cartridge,bullet,powder,charge_g,velocity_ms,source_class\n308-match,b,p,2,800,bogus\n',
        'bad.csv',
      ),
    ).toThrow(DataError)
    const r = await verify({
      rows: classedPath,
      records: recordRoots,
      split: 'validation',
      final: false,
    })
    expect(validateSchema(r), JSON.stringify(validateSchema.errors)).toBe(true)
    expect(r).toMatchObject({
      bySourceClass: {
        'maker-tested': { velocity: { median: expect.closeTo(0.01, 9) } },
        independent: { velocity: { median: expect.closeTo(0.03, 9) } },
        other: { velocity: { median: expect.closeTo(0.06, 9) } },
      },
      leaveOneSourceOut: {
        bySourceClass: {
          'maker-tested': { rows: { used: 1 } },
          independent: { rows: { used: 1 } },
          other: { rows: { used: 1 } },
        },
      },
      extrapolation: {
        chargeRatio: {
          bottom: { bySourceClass: { 'maker-tested': { rows: { used: 1 } } } },
          top: { bySourceClass: { other: { rows: { used: 1 } } } },
        },
      },
    })
    const table = verifyTable(r)
    for (const line of [
      'source class maker-tested',
      'source class independent',
      'source class other',
      '  class maker-tested',
      '  source class independent PIT (deciles %):',
    ])
      expect(table).toContain(line)
  })
})

describe('source classes in compare', () => {
  it('reports compare changes per source class', async () => {
    const cmp = await compare(
      { rows: classedPath, records: recordRoots, split: 'validation', final: false },
      'm3',
      'm3',
    )
    expect(Object.keys(cmp.change.bySourceClass ?? {})).toEqual([
      'maker-tested',
      'independent',
      'other',
    ])
    expect(compareTable(cmp)).toContain('source class independent')
  })
})

describe('validation-only splits with --params fit-on-training', { timeout: 60_000 }, () => {
  it('refits without the held-out source and without the held-out tails', async () => {
    const r = await verify({
      rows: fitPath,
      records: recordRoots,
      split: 'validation',
      final: false,
      params: 'fit-on-training',
    })
    expect(validateSchema(r), JSON.stringify(validateSchema.errors)).toBe(true)
    expect(r.leaveOneSourceOut).toMatchObject({
      sources: 2,
      overall: {
        rows: { inSplit: 3, used: 2, notUsed: { noPowderModel: 1 } },
        velocity: { median: expect.closeTo(0, 6) },
      },
    })
    expect(r.extrapolation).toMatchObject({
      barrelLength: {
        bottom: {
          fit: { powders: 1, notFitted: { noUsableRow: 1 } },
          interval: { trainingRows: 6 },
          overall: { rows: { inSplit: 1, used: 0, notUsed: { noPowderModel: 1 } } },
        },
        top: {
          fit: { powders: 2 },
          interval: { trainingRows: 6 },
          overall: { rows: { inSplit: 1, used: 1 } },
        },
      },
    })
  })
})
