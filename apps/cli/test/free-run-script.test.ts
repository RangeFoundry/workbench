import { interior } from '@rangefoundry/ballistics'
import { describe, expect, it, vi } from 'vitest'
import { choiceOf, freeRunCheck } from '../scripts/free-run.mts'
import { fitPowders } from '../src/fit.ts'
import { freeRuns } from '../src/free-run.ts'
import type { Records } from '../src/records.ts'
import { readRows } from '../src/rows.ts'
import { records, rowsCsv, type Spec, writeRows } from './fixture.ts'

vi.mock('@rangefoundry/catalog-files', async (original) =>
  (await import('./records-memo.ts')).memoRecords(await original<typeof import('@rangefoundry/catalog-files')>()),
)

// 308-match is a validation cartridge, 30-br a training one
const specs: Spec[] = [
  ...[2.0, 2.2, 2.4].flatMap((charge, k): Spec[] => [
    { cartridge: '30-br', charge, velocity: 0.02 * k, pressure: 0.05, table: 'table-a', sourceClass: 'maker-tested' },
    {
      cartridge: '308-match',
      charge,
      velocity: -0.01 * k,
      pressure: 0.1,
      table: 'table-b',
      sourceClass: 'maker-tested',
    },
  ]),
  ...[2.1, 2.3].map(
    (charge): Spec => ({
      cartridge: '308-match',
      charge,
      velocity: 0.03,
      table: 'table-c',
      sourceClass: 'independent',
    }),
  ),
]

const rows = readRows(writeRows(rowsCsv(specs))).rows
const result = freeRunCheck(rows, records, interior)

/** The fitted burn-coefficient factor of the fixture powder on `r`. */
const factor = (r: Records) =>
  fitPowders(rows, r, interior, { velocitySigma: 0.03 }).powders['fixture-powder-fp40']?.factor

describe('freeRunCheck', () => {
  it('fits and counts the rows of each split for today and every variant', () => {
    expect(result.today.training.rows.used).toBe(3)
    expect(result.today.validation.rows.used).toBe(5)
    expect(Object.keys(result.variants)).toEqual(['ramp', 'start', 'neck'])
    for (const v of Object.values(result.variants)) {
      expect(v.validation.variant.rows.used).toBe(5)
      expect(v.validation.refusedByOneOnly).toEqual({ today: 0, variant: 0 })
    }
  })

  it('fits the burn coefficients under the variant laid over the records', () => {
    expect(factor({ ...records, freeRun: freeRuns.neck })).not.toBe(factor(records))
  })

  it('scores the rows under the variant', () => {
    // no training row has a jump, so the start variant fits as today and only its scoring differs
    const validation = result.variants.start?.validation
    expect(validation?.variant.velocity?.median).not.toBe(validation?.today.velocity?.median)
  })

  it('counts the used rows whose seating gives a jump', () => {
    expect(result.today.training.jumped).toBe(0)
    expect(result.today.validation.jumped).toBe(5)
  })

  it('names no powder, cartridge or table', () => {
    const text = JSON.stringify(result)
    for (const name of ['fixture-', '308-match', '30-br', 'table-']) expect(text).not.toContain(name)
  })

  it('prints no statistic of a group under five rows', () => {
    expect(result.today.training.velocity).toBeNull()
    expect(result.today.validation.velocity).not.toBeNull()
    // 5 used validation rows, 3 of them print a pressure
    expect(result.today.validation.pressure).toBeNull()
    expect(result.today.validation.bySourceClass['independent']).toEqual({ rows: 2, velocity: null, pressure: null })
    expect(result.choice).toBeNull()
  })
})

const classOf = (median: number, p90: number) => ({
  rows: 50,
  velocity: { median, p90 },
  pressure: null,
})

const today = {
  velocity: { median: 0.04, p90: 0.1 },
  pressure: { median: 0.2, p90: 0.5, rows: 50 },
  pressureBound: 0.3,
  elasticity: 0.9,
  bySourceClass: { 'maker-tested': classOf(0.04, 0.1), independent: classOf(0.05, 0.12) },
}

/** Today's groups with the velocity errors of all rows and both deciding classes lowered by `drop`. */
const lowered = (drop: number) => ({
  ...today,
  velocity: { median: 0.04 - drop, p90: 0.1 },
  bySourceClass: { 'maker-tested': classOf(0.04 - drop, 0.1), independent: classOf(0.05 - drop, 0.12) },
})

describe('choiceOf', () => {
  it('chooses the variant of the largest drop of at least 0.1 percentage points that is not worse elsewhere', () => {
    expect(choiceOf({ a: { today, variant: lowered(0.005) }, b: { today, variant: lowered(0.01) } })).toBe('b')
  })

  it('keeps today for a drop under 0.1 percentage points', () => {
    expect(choiceOf({ a: { today, variant: lowered(0.0005) } })).toBe('today')
  })

  it('keeps today where a lower velocity error comes with a higher pressure bound', () => {
    expect(choiceOf({ a: { today, variant: { ...lowered(0.01), pressureBound: 0.35 } } })).toBe('today')
  })

  it('keeps today where the drop does not hold on the independent rows', () => {
    const variant = lowered(0.01)
    const bySourceClass = { ...variant.bySourceClass, independent: classOf(0.05, 0.13) }
    expect(choiceOf({ a: { today, variant: { ...variant, bySourceClass } } })).toBe('today')
  })

  it('keeps today where the elasticity ratio moves more than 0.05 further from 1', () => {
    expect(choiceOf({ a: { today, variant: { ...lowered(0.01), elasticity: 0.84 } } })).toBe('today')
    expect(choiceOf({ a: { today, variant: { ...lowered(0.01), elasticity: 0.86 } } })).toBe('a')
    expect(choiceOf({ a: { today, variant: { ...lowered(0.01), elasticity: null } } })).toBe('a')
  })

  it('decides nothing where a pressure value or a deciding class is not printed', () => {
    const variant = lowered(0.01)
    expect(choiceOf({ a: { today: { ...today, pressure: null }, variant } })).toBeNull()
    expect(choiceOf({ a: { today, variant: { ...variant, pressureBound: null } } })).toBeNull()
    const bySourceClass = { 'maker-tested': variant.bySourceClass['maker-tested'] }
    expect(choiceOf({ a: { today, variant: { ...variant, bySourceClass } } })).toBeNull()
  })
})
