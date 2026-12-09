import { normalsFrom, seededUniforms } from '@rangefoundry/statistics'
import { describe, expect, it } from 'vitest'
import { residualCheck, type Sample } from '../scripts/velocity-residual.mts'

/** Samples whose log ratio of printed over model velocity is `bias` of the charge ratio plus 1 % noise. */
function samples(bias: (chargeRatio: number) => number): Sample[] {
  const uniform = seededUniforms(7)
  const normal = normalsFrom(uniform)
  return Array.from({ length: 1200 }, (_, i): Sample => {
    const chargeRatio = 0.05 + 0.45 * uniform()
    const model = 800
    return {
      split: i % 4 === 0 ? 'validation' : 'training',
      table: ['a', 'b', 'c'][i % 3],
      sourceClass: i % 4 === 0 && i < 12 ? 'independent' : 'maker-tested',
      family: i % 2 === 0 ? 'single-base/extruded' : 'double-base/ball',
      covariates: [chargeRatio, 600, 8, 600, 230],
      model,
      printed: model * Math.exp(bias(chargeRatio) + 0.01 * normal()),
    }
  })
}

describe('residualCheck', () => {
  it('beats the physics residual on held-out rows when the residual follows a covariate', () => {
    const result = residualCheck(samples((r) => 0.2 * (r - 0.25)))
    expect(result.cartridgesHeldOut?.overall?.beats).toBe(true)
    expect(result.leaveOneSourceOut.overall?.beats).toBe(true)
    expect(result.leaveOneSourceOut.sources).toBe(3)
    // 3 independent validation rows: too few to print
    expect(result.cartridgesHeldOut?.bySourceClass).not.toHaveProperty('independent')
  })

  it('does not beat it when the residual is noise', () => {
    const result = residualCheck(samples(() => 0))
    expect(result.cartridgesHeldOut?.overall?.beats).toBe(false)
    expect(result.leaveOneSourceOut.overall?.beats).toBe(false)
  })
})
