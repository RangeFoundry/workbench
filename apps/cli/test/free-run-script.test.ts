import { interior } from '@rangefoundry/ballistics'
import { describe, expect, it, vi } from 'vitest'
import { choiceOf, freeRunCheck } from '../scripts/free-run.mts'
import { freeRuns } from '../src/free-run.ts'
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

describe('freeRunCheck', () => {
  it('fits and counts the rows of each split for every variant', () => {
    expect(Object.keys(result.variants)).toEqual(['ramp', 'start', 'neck'])
    for (const v of Object.values(result.variants)) {
      expect(v.training.all.rows.used).toBe(3)
      expect(v.validation.all.rows.used).toBe(5)
      expect(v.validation.all.refusedByOneOnly).toEqual({ before: 0, after: 0 })
    }
  })

  it('refits the burn coefficients under the variant', () => {
    // rows the neck variant prints exactly: only a fit under it scores them without error
    const exact = specs.map((s): Spec => ({ ...s, velocity: 0 }))
    const neckRows = readRows(writeRows(rowsCsv(exact, { ...records, freeRun: freeRuns.neck }))).rows
    const validation = freeRunCheck(neckRows, records, interior).variants.neck?.validation.all
    expect(validation?.after.velocity?.median).toBeLessThan(1e-4)
    expect(validation?.before.velocity?.median).toBeGreaterThan(1e-3)
  })

  it('scores the rows under the variant', () => {
    // no training row has a jump, so the start variant fits as today and only its scoring differs
    const validation = result.variants.start?.validation.all
    expect(validation?.after.velocity?.median).not.toBe(validation?.before.velocity?.median)
  })

  it('counts the used rows whose seating gives a jump', () => {
    expect(result.variants.ramp?.training.jumped).toBe(0)
    expect(result.variants.ramp?.validation.jumped).toBe(5)
  })

  it('names no powder, cartridge or table', () => {
    const text = JSON.stringify(result)
    for (const name of ['fixture-', '308-match', '30-br', 'table-']) expect(text).not.toContain(name)
  })

  it('prints no statistic of a group under five rows', () => {
    const { training, validation } = result.variants.ramp ?? {}
    expect(training?.all.before.velocity).toBeNull()
    expect(validation?.all.before.velocity).not.toBeNull()
    // 5 used validation rows, 3 of them print a pressure
    expect(validation?.all.before.pressure).toBeNull()
    expect(validation?.bySourceClass.independent?.before.velocity).toBeNull()
    expect(result.choice).toBeNull()
  })
})

const errors = (median: number, p90: number) => ({ median, p90 })

const side = (
  velocity = errors(0.04, 0.1),
  pressure: ReturnType<typeof errors> | null = errors(0.2, 0.5),
  elasticity: number | null = 0.9,
) => ({
  velocity,
  pressure,
  elasticity,
})

const classOf = (before: number, after: number) => ({
  before: side(errors(before, 0.1)),
  after: side(errors(after, 0.1)),
})

/** A variant whose velocity median falls by `drop` on all rows and on both deciding classes, its `after` side changed by `after`. */
const lowered = (drop: number, after: Partial<ReturnType<typeof side>> = {}, bound = 0.3) => ({
  all: { before: side(), after: { ...side(errors(0.04 - drop, 0.1)), ...after } },
  bySourceClass: { 'maker-tested': classOf(0.04, 0.04 - drop), independent: classOf(0.05, 0.05 - drop) },
  pressureBound: { before: 0.3, after: bound },
})

describe('choiceOf', () => {
  it('chooses the variant of the largest drop of at least 0.1 percentage points that is not worse elsewhere', () => {
    expect(choiceOf({ a: lowered(0.005), b: lowered(0.01) })).toBe('b')
  })

  it('keeps today for a drop under 0.1 percentage points', () => {
    expect(choiceOf({ a: lowered(0.0005) })).toBe('today')
  })

  it('keeps today where a lower velocity median comes with a higher velocity P90 or pressure error', () => {
    expect(choiceOf({ a: lowered(0.01, { velocity: errors(0.03, 0.11) }) })).toBe('today')
    expect(choiceOf({ a: lowered(0.01, { pressure: errors(0.21, 0.5) }) })).toBe('today')
    expect(choiceOf({ a: lowered(0.01, { pressure: errors(0.2, 0.51) }) })).toBe('today')
    expect(choiceOf({ a: lowered(0.01, {}, 0.35) })).toBe('today')
  })

  it('keeps today where the drop does not hold on the independent rows', () => {
    const variant = lowered(0.01)
    const bySourceClass = { ...variant.bySourceClass, independent: classOf(0.05, 0.0495) }
    expect(choiceOf({ a: { ...variant, bySourceClass } })).toBe('today')
  })

  it('keeps today where the elasticity ratio moves more than 0.05 further from 1', () => {
    expect(choiceOf({ a: lowered(0.01, { elasticity: 0.84 }) })).toBe('today')
    expect(choiceOf({ a: lowered(0.01, { elasticity: 0.86 }) })).toBe('a')
    expect(choiceOf({ a: lowered(0.01, { elasticity: null }) })).toBe('a')
  })

  it('decides nothing where a pressure value or a deciding class is not printed', () => {
    expect(choiceOf({ a: lowered(0.01, { pressure: null }) })).toBeNull()
    const variant = lowered(0.01)
    expect(choiceOf({ a: { ...variant, pressureBound: { before: null, after: 0.3 } } })).toBeNull()
    const bySourceClass = { 'maker-tested': variant.bySourceClass['maker-tested'] }
    expect(choiceOf({ a: { ...variant, bySourceClass } })).toBeNull()
  })
})
