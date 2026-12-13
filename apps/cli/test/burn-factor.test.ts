import { interior } from '@rangefoundry/ballistics'
import { describe, expect, it, vi } from 'vitest'
import { burnFactorOf, withBurnFactor } from '../src/burn-factor.ts'
import { outcomes } from '../src/evaluate.ts'
import { isUsed } from '../src/metrics.ts'
import { readRows } from '../src/rows.ts'
import { splits } from '../src/split.ts'
import { records, rowsCsv, writeRows } from './fixture.ts'

vi.mock('@rangefoundry/catalog-files', async (original) =>
  (await import('./records-memo.ts')).memoRecords(await original<typeof import('@rangefoundry/catalog-files')>()),
)

/** The used outcomes, at the record burn coefficients, of `count` rows of one 308-match ladder printed by the model with every burn coefficient 1.1 times its record's. */
function fasterLadder(count: number) {
  const specs = Array.from({ length: count }, (_, i) => ({
    cartridge: '308-match',
    powder: 'fixture-powder-sp20',
    charge: 2 + 0.025 * i,
    velocity: 0,
  }))
  const { rows } = readRows(writeRows(rowsCsv(specs, withBurnFactor(records, 1.1))))
  return outcomes(rows, records, interior, splits).filter(isUsed)
}

describe('burnFactorOf', () => {
  it('finds the factor of the rows, its log halved by shrinkage on 30 rows', () => {
    const fit = burnFactorOf(fasterLadder(30), records, interior)
    // exp(30 / (30 + 30) * ln 1.1) = sqrt(1.1)
    expect(fit.rows).toBe(30)
    expect(fit.factor).toBeCloseTo(1.048809, 5)
  })

  it('fits no factor on fewer than 30 rows', () => {
    expect(burnFactorOf(fasterLadder(29), records, interior)).toEqual({ rows: 29, reason: 'tooFewRows' })
  })
})
