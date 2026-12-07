import { describe, expect, it, vi } from 'vitest'
import { compare, verify } from '../src/commands.ts'
import { Refusal } from '../src/errors.ts'
import { loadRecords } from '../src/records.ts'
import type { Metrics } from '../src/result.ts'
import { rowsPath } from './data.ts'
import { recordRoots, rootWithEstimate, rowsCsv, writeRows } from './fixture.ts'

vi.mock('@rangefoundry/catalog-files', async (original) =>
  (await import('./records-memo.ts')).memoRecords(
    await original<typeof import('@rangefoundry/catalog-files')>(),
  ),
)

const options = { rows: rowsPath, records: recordRoots, split: 'validation', final: false } as const

/** fp40: errors 0.01, 0.02 and 0.10 (and the unused rows of unknown cartridge, bullet and barrel). */
function expectDouble(double: Metrics | undefined) {
  expect(double?.rows.used).toBe(3)
  expect(double?.velocity?.median).toBeCloseTo(0.02, 9)
  expect(double?.velocity?.p90).toBeCloseTo(0.084, 9)
}

/** sp20: errors 0.03 and 0.04. */
function expectSingle(single: Metrics | undefined) {
  expect(single?.velocity?.median).toBeCloseTo(0.035, 9)
  expect(single?.velocity?.p90).toBeCloseTo(0.039, 9)
  expect(single?.pressure).toBeNull()
}

describe('verify on the validation split', () => {
  it('gives the errors the rows were built with', async () => {
    const r = await verify(options)
    expect(r.overall.rows).toEqual({
      inSplit: 12,
      used: 5,
      notUsed: {
        unknownCartridge: 1,
        unknownBullet: 1,
        unknownPowder: 1,
        noPowderModel: 1,
        noCaseCapacity: 1,
        noBarrelLength: 1,
        modelRefused: 1,
      },
    })
    // errors 0.01, 0.02, 0.03, 0.04, 0.10
    expect(r.overall.velocity?.median).toBeCloseTo(0.03, 9)
    expect(r.overall.velocity?.p90).toBeCloseTo(0.076, 9)
    // pressure errors 0.1 and 0.2
    expect(r.overall.pressure?.rows).toBe(2)
    expect(r.overall.pressure?.median).toBeCloseTo(0.15, 9)
    expect(r.overall.pressure?.p90).toBeCloseTo(0.19, 9)
  })

  it('calibrates the interval on the training split and counts the rows inside it', async () => {
    const r = await verify(options)
    // training errors e of 0.01 to 0.10, alternating in sign, are |model - v| / model = |e| / (1 + e) of 0.0099 to 0.1111: the 90th percentile is 0.08696 + 0.1 * (0.11111 - 0.08696)
    expect(r.interval.trainingRows).toBe(10)
    expect(r.interval.byBarrel).toEqual({
      rifle: { halfWidth: expect.closeTo(0.089372, 6), trainingRows: 10 },
    })
    // the band is the model velocity times (1 +/- h), so v is inside when |model - v| / model <= h: the row printed 10 % below the model is at 0.0909 of it, outside
    expect(r.overall.interval?.coverage).toBeCloseTo(0.8, 12)
  })

  it('groups by powder family and by powder', async () => {
    const r = await verify(options)
    expect(Object.keys(r.byFamily)).toEqual([
      'double/extruded',
      'single/ball',
      'unknown',
      'unspecified/flake',
    ])
    expectDouble(r.byFamily['double/extruded'])
    expectSingle(r.byFamily['single/ball'])
    expect(r.byFamily.unknown?.rows).toMatchObject({ inSplit: 1, used: 0 })
    expect(r.byFamily.unknown?.velocity).toBeNull()
    expect(r.byPowder['fixture-powder-sp20']?.rows.used).toBe(2)
    expect(r.byPowder['no-powder']?.rows.notUsed).toEqual({ unknownPowder: 1 })
  })
})

describe('verify: the model version', () => {
  it('prints the model version, and no table label', async () => {
    const r = await verify(options)
    expect(r.modelVersion).toMatch(/^[0-9a-f]{64}$/)
    expect(r.model).toBe('m3')
    expect(r.split).toBe('validation')
    expect(r.final).toBe(false)
    expect(JSON.stringify(r)).not.toMatch(/table(One|Two)/)
  })

  it('changes the model version with the rows and with the model, not with the split', async () => {
    const same = await verify(options)
    expect((await verify({ ...options, split: 'training' })).modelVersion).toBe(same.modelVersion)
    const other = writeRows(
      rowsCsv([
        { cartridge: '308-match', charge: 2.0, velocity: 0.01 },
        { cartridge: '30-br', charge: 2.0, velocity: 0.01 },
      ]),
    )
    expect((await verify({ ...options, rows: other })).modelVersion).not.toBe(same.modelVersion)
    const worse = await verify(
      options,
      new URL('./fixtures/worse-model.mjs', import.meta.url).pathname,
    )
    expect(worse.modelVersion).not.toBe(same.modelVersion)
    expect(worse.model).toMatch(/worse-model\.mjs$/)
  })
})

const near = (x: number) => expect.closeTo(x, 9)

describe('verify with --per-row', () => {
  it('adds the signed errors of the used rows of the split, by their position among the rows read', async () => {
    const r = await verify({ ...options, perRow: true })
    expect(r.rows).toEqual([
      {
        row: 0,
        cartridge: '308-match',
        velocity: near(0.01),
        pressure: near(0.1),
        barrel: 'rifle',
      },
      {
        row: 1,
        cartridge: '308-match',
        velocity: near(-0.02),
        pressure: near(0.2),
        barrel: 'rifle',
      },
      { row: 2, cartridge: '308-match', velocity: near(0.03), barrel: 'rifle' },
      { row: 3, cartridge: '30-30-win', velocity: near(-0.04), barrel: 'rifle' },
      { row: 4, cartridge: '30-30-win', velocity: near(0.1), barrel: 'rifle' },
    ])
    // the training rows follow the twelve rows of the validation split in the file
    const training = await verify({ ...options, split: 'training', perRow: true })
    expect(training.rows?.map((e) => e.row)).toEqual([12, 13, 14, 15, 16, 17, 18, 19, 20, 21])
  })
})

describe('verify with --group-by', () => {
  it('adds the groups of the key, here the cartridge', async () => {
    const r = await verify({ ...options, groupBy: 'cartridge' })
    expect(r.grouped?.by).toBe('cartridge')
    const groups = r.grouped?.groups ?? {}
    expect(Object.keys(groups)).toEqual(['30-30-win', '308-match', '7-62-x-54-r', 'unknown-4'])
    // 30-30-win: errors 0.04 and 0.10
    expect(groups['30-30-win']?.velocity?.median).toBeCloseTo(0.07, 9)
    expect(groups['7-62-x-54-r']?.rows.notUsed).toEqual({ noCaseCapacity: 1 })
  })

  it('groups by bullet construction', async () => {
    const r = await verify({ ...options, groupBy: 'construction' })
    expect(Object.keys(r.grouped?.groups ?? {})).toEqual(['cup-and-core', 'unknown'])
  })

  it('has no groups without the option', async () => {
    expect((await verify(options)).grouped).toBeUndefined()
  })
})

describe('verify with an estimated case capacity', () => {
  it('reports the rows of the estimate in their own block and leaves the other figures as they were', async () => {
    const before = await verify({ ...options, perRow: true, groupBy: 'cartridge' })
    const records = [...recordRoots, rootWithEstimate('7-62-x-54-r', 4.1)]
    const after = await verify({ ...options, records, perRow: true, groupBy: 'cartridge' })
    const { noCaseCapacity, ...others } = before.overall.rows.notUsed
    expect(noCaseCapacity).toBe(1)
    expect(after.overall).toEqual({
      ...before.overall,
      rows: { ...before.overall.rows, notUsed: { ...others, estimatedCapacity: 1 } },
    })
    expect(after.grouped?.groups['7-62-x-54-r']?.rows.notUsed).toEqual({ estimatedCapacity: 1 })
    expect(before.estimatedCapacity).toBeUndefined()
    expect(after.estimatedCapacity?.rows).toEqual({ inSplit: 1, used: 1, notUsed: {} })
    // the row of 7-62-x-54-r among the used rows, flagged
    const estimated = {
      row: 9,
      cartridge: '7-62-x-54-r',
      velocity: expect.any(Number),
      barrel: 'rifle',
      capacity: 'estimated',
    }
    expect(after.rows).toEqual([...(before.rows ?? []), estimated])
    expect(after.estimatedCapacity?.velocity?.median).toBeCloseTo(
      Math.abs(after.rows?.at(-1)?.velocity ?? 0),
      12,
    )
  })
})

describe('verify with an estimated case capacity, rows refused before the capacity', () => {
  it('keeps their reason and leaves them out of the estimate', async () => {
    const rows = writeRows(
      rowsCsv([
        { cartridge: '308-match', charge: 2.0, velocity: 0.01 },
        { cartridge: '7-62-x-54-r', charge: 2.0, velocity: 0 },
        { cartridge: '7-62-x-54-r', powder: 'fixture-powder-plain', charge: 2.0, velocity: 0 },
        { cartridge: '7-62-x-54-r', powder: 'no-powder', charge: 2.0, velocity: 0 },
      ]),
    )
    const records = [...recordRoots, rootWithEstimate('7-62-x-54-r', 4.1)]
    const r = await verify({ ...options, rows, records })
    expect(r.overall.rows.notUsed).toEqual({
      unknownPowder: 1,
      noPowderModel: 1,
      estimatedCapacity: 1,
    })
    expect(r.estimatedCapacity?.rows).toEqual({ inSplit: 1, used: 1, notUsed: {} })
  })
})

describe('verify on the other splits', () => {
  it('refuses the test split without --final, and runs it with it', async () => {
    await expect(verify({ ...options, split: 'test' })).rejects.toThrow(Refusal)
    const r = await verify({ ...options, split: 'test', final: true })
    expect(r.final).toBe(true)
    // errors 0.02, 0.05, 0.06
    expect(r.overall.velocity?.median).toBeCloseTo(0.05, 9)
    expect(r.overall.velocity?.p90).toBeCloseTo(0.058, 9)
  })

  it('runs the training split on its own rows', async () => {
    const r = await verify({ ...options, split: 'training' })
    expect(r.overall.rows).toMatchObject({ inSplit: 10, used: 10 })
    expect(r.overall.velocity?.median).toBeCloseTo(0.055, 9)
    expect(r.overall.interval?.coverage).toBeCloseTo(0.9, 12)
  })

  it('refuses a split without a row that can be used', async () => {
    const only = writeRows(rowsCsv([{ cartridge: '308-match', charge: 2.0, velocity: 0.01 }]))
    await expect(verify({ ...options, rows: only, split: 'test', final: true })).rejects.toThrow(
      /no row of the test split could be evaluated \(0 in the split\)/,
    )
  })

  it('has no interval without a training row', async () => {
    const only = writeRows(rowsCsv([{ cartridge: '308-match', charge: 2.0, velocity: 0.01 }]))
    const r = await verify({ ...options, rows: only })
    expect(r.interval).toEqual({ basis: 'training', byBarrel: {}, trainingRows: 0 })
    expect(r.overall.interval).toBeNull()
  })
})

describe('verify pressure upper bound', () => {
  it('calibrates on held-out validation rows rather than in-sample training rows', async () => {
    const training = Array.from({ length: 10 }, (_, i) => ({
      cartridge: '30-br',
      charge: 2.0 + 0.05 * i,
      velocity: 0,
      pressure: 0,
      table: `t${i}`,
    }))
    // printed = (1 + excess) * model for excess 0.31..0.40 -> full bound 0.40, LOSO coverage 9/10
    const validation = Array.from({ length: 10 }, (_, i) => {
      const excess = 0.31 + 0.01 * i
      return {
        cartridge: '308-match',
        charge: 2.0 + 0.05 * i,
        velocity: 0,
        pressure: 1 / (1 + excess) - 1,
        table: `v${i}`,
      }
    })
    const rows = writeRows(rowsCsv([...training, ...validation]))
    const r = await verify({ ...options, rows })
    expect(r.pressureBound).toEqual({
      basis: 'validation',
      level: 0.9,
      groupBy: 'table',
      upperBound: expect.closeTo(0.4, 9),
      groups: 10,
      minGroups: 9,
      rows: 10,
    })
    expect(r.overall.pressureBound).toEqual({
      rows: 10,
      groups: 10,
      underPredicted: 1,
      coverage: 0.9,
      groupCoverage: 0.9,
    })
    // --split training must never calibrate a conformal bound on in-sample training rows
    const trainRun = await verify({ ...options, rows, split: 'training' })
    expect(trainRun.pressureBound).toBeUndefined()
    expect(trainRun.overall.pressureBound).toEqual({
      rows: 10,
      groups: 10,
      underPredicted: 0,
      coverage: null,
      groupCoverage: null,
    })
  })
})

describe('verify pressure upper bound on estimated capacity and legacy baselines', () => {
  it('scores estimatedCapacity rows from an external source against the validation upper bound', async () => {
    const estRecords = [...recordRoots, rootWithEstimate('7-62-x-54-r', 4.1)]
    const validation = Array.from({ length: 10 }, (_, i) => ({
      cartridge: '308-match',
      charge: 2.0 + 0.05 * i,
      velocity: 0,
      pressure: 1 / (1.31 + 0.01 * i) - 1,
      table: `v${i}`,
    }))
    const rows = writeRows(
      rowsCsv(
        [
          ...validation,
          {
            cartridge: '7-62-x-54-r',
            charge: 2.0,
            velocity: 0,
            pressure: 1 / 1.35 - 1,
            table: 'ext-source',
          },
        ],
        loadRecords(estRecords),
      ),
    )
    const estRun = await verify({ ...options, rows, records: estRecords })
    expect(estRun.estimatedCapacity?.pressureBound).toEqual({
      rows: 1,
      groups: 1,
      underPredicted: 1,
      coverage: 1,
      groupCoverage: 1,
    })
  })

  it('compares against a saved baseline written without pressureBound', async () => {
    const { pressureBound: _pb, overall, ...rest } = await verify(options)
    const { pressureBound: _om, ...legacyOverall } = overall
    const legacy = writeRows(JSON.stringify({ ...rest, overall: legacyOverall }), 'legacy.json')
    const compared = await compare(options, legacy, 'm3')
    expect(compared.change.overall.pressureP90).toBe(0)
  })
})
