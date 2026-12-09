import { interior } from '@rangefoundry/ballistics'
import { describe, expect, it, vi } from 'vitest'
import { unseenPriorsCheck } from '../scripts/unseen-priors.mts'
import { readRows } from '../src/rows.ts'
import { records, rowsCsv, type Spec, writeRows } from './fixture.ts'

vi.mock('@rangefoundry/catalog-files', async (original) =>
  (await import('./records-memo.ts')).memoRecords(
    await original<typeof import('@rangefoundry/catalog-files')>(),
  ),
)

const powders = ['sp20', 'sp21', 'sp22', 'sp25'].map((p) => `fixture-powder-${p}`)

// 308-match is a validation cartridge, 30-br a training one
const specs: Spec[] = [
  ...powders.flatMap((powder, k): Spec[] => [
    {
      cartridge: '308-match',
      powder,
      charge: 2.2,
      velocity: 0.01 * k,
      pressure: 0.05,
      table: 'table-a',
      sourceClass: 'maker-tested',
    },
    {
      cartridge: '30-br',
      powder,
      charge: 2.0,
      velocity: -0.02,
      pressure: 0.1 * k,
      table: 'table-a',
      sourceClass: 'maker-tested',
    },
    { cartridge: '30-br', powder, charge: 2.4, velocity: 0.03, pressure: -0.1, table: 'table-b' },
  ]),
  ...powders.slice(0, 2).map(
    (powder): Spec => ({
      cartridge: '308-match',
      powder,
      charge: 2.4,
      velocity: 0.02,
      table: 'table-c',
      sourceClass: 'independent',
    }),
  ),
]

const fitted = {
  powders: Object.fromEntries(
    powders.map((id) => [
      id,
      { vivacity: { value: records.powders.get(id)?.interior?.vivacity.value ?? 0 } },
    ]),
  ),
  notFitted: {},
}

const result = unseenPriorsCheck(
  readRows(writeRows(rowsCsv(specs))).rows,
  records,
  fitted,
  interior,
)

describe('unseenPriorsCheck', () => {
  it('runs the training and validation splits only', () => {
    expect(Object.keys(result)).not.toContain('test')
    expect(result.training.all.rows.used).toBe(8)
    expect(result.validation.all.rows.used).toBe(6)
  })

  it('names no powder, cartridge or table', () => {
    const text = JSON.stringify(result)
    for (const name of ['fixture-powder', '308-match', '30-br', 'table-'])
      expect(text).not.toContain(name)
  })

  it('prints no statistic of a group under five rows', () => {
    const independent = result.validation.bySourceClass.independent
    expect(independent?.rows.used).toBe(2)
    expect(independent?.before).toEqual({ velocity: null, pressure: null })
    expect(independent?.after).toEqual({ velocity: null, pressure: null })
    expect(independent?.pressureCoverage).toBeNull()
    expect(result.gain).toBeNull()
  })

  it('prints a statistic on five rows or more, the pressure counted on its own rows', () => {
    expect(result.validation.all.after.velocity).not.toBeNull()
    // 6 used validation rows, 4 of them print a pressure
    expect(result.validation.all.after.pressure).toBeNull()
    expect(result.pressureWidening).not.toBeNull()
  })
})
