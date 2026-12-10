import { interior } from '@rangefoundry/ballistics'
import { describe, expect, it, vi } from 'vitest'
import { burnFactorCheck } from '../scripts/burn-factor.mts'
import { cartridgeBurnFactor, withBurnFactor } from '../src/burn-factor.ts'
import { readRows } from '../src/rows.ts'
import { records, rowsCsv, type Spec, writeRows } from './fixture.ts'

vi.mock('@rangefoundry/catalog-files', async (original) =>
  (await import('./records-memo.ts')).memoRecords(await original<typeof import('@rangefoundry/catalog-files')>()),
)

// 308-match is a validation cartridge; sp20 is in the fit half of the powder split, sp21 in the held half
const ladder = (powder: string, count: number): Spec[] =>
  Array.from({ length: count }, (_, i) => ({ cartridge: '308-match', powder, charge: 2 + 0.025 * i, velocity: 0 }))

/** The rows of `specs`, printed by the model with every burn coefficient 1.1 times its record's. */
const fasterRows = (specs: readonly Spec[]) => readRows(writeRows(rowsCsv(specs, withBurnFactor(records, 1.1)))).rows

describe('cartridgeBurnFactor', () => {
  it('finds the factor of the rows, its log halved by shrinkage on 20 rows', () => {
    const fit = cartridgeBurnFactor(fasterRows(ladder('fixture-powder-sp20', 20)), records, interior)
    // exp(20 / (20 + 20) * ln 1.1) = sqrt(1.1)
    expect(fit.rows).toBe(20)
    expect(fit.factor).toBeCloseTo(1.048809, 5)
  })

  it('fits no factor on fewer than 20 rows', () => {
    expect(cartridgeBurnFactor(fasterRows(ladder('fixture-powder-sp20', 19)), records, interior)).toEqual({
      rows: 19,
      reason: 'tooFewRows',
    })
  })
})

describe('burnFactorCheck', () => {
  it('fits the factor on the fit half and scores it on the held half', () => {
    const rows = fasterRows([...ladder('fixture-powder-sp20', 20), ...ladder('fixture-powder-sp21', 6)])
    const fitted = { powders: {}, notFitted: {} }
    const result = burnFactorCheck(rows, records, fitted, interior)
    expect(result.factors).toMatchObject({ cartridges: 1, fitted: 1, tooFewRows: 0, outOfRange: 0, rows: 20 })
    expect(result.validation.all.rows.used).toBe(6)
    const { before, after } = result.validation.all
    expect(after.velocity?.median).toBeLessThan(before.velocity?.median ?? 0)
  })
})
