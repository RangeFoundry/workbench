import { normalsFrom, seededUniforms } from '@rangefoundry/statistics'
import { describe, expect, it } from 'vitest'
import { boost, residualCheck } from '../scripts/velocity-residual.mts'
import type { Outcome } from '../src/evaluate.ts'

/** Outcomes of a model velocity of charge elasticity 0.3, whose log ratio of printed over model velocity is `bias` of the charge ratio plus 1 % noise, every fourth one in the validation split. */
function check(bias: (chargeRatio: number) => number) {
  const uniform = seededUniforms(7)
  const normal = normalsFrom(uniform)
  const covariates = new Map<Outcome, number[]>()
  const all = Array.from({ length: 1200 }, (_, index): Outcome => {
    const chargeRatio = 0.05 + 0.45 * uniform()
    const model = 800 * (chargeRatio / 0.25) ** 0.3
    const outcome: Outcome = {
      index,
      row: {
        line: index + 1,
        cartridge: `c${index % 10}`,
        bullet: 'b',
        powder: 'p',
        charge: 10 * chargeRatio,
        velocity: model * Math.exp(bias(chargeRatio) + 0.01 * normal()),
        barrel: 600,
        table: ['a', 'b', 'c'][index % 3],
        sourceClass: index % 4 === 0 && index < 12 ? 'independent' : 'maker-tested',
      },
      split: index % 4 === 0 ? 'validation' : 'training',
      family: index % 2 === 0 ? 'single/extruded' : 'double/ball',
      construction: 'unspecified',
      prediction: { velocity: model, pressure: 3e8 },
    }
    covariates.set(outcome, [chargeRatio, 600, 8, 600, 230])
    return outcome
  })
  return residualCheck(
    all.filter((o) => o.split === 'training'),
    all.filter((o) => o.split === 'validation'),
    covariates,
  )
}

describe('residualCheck', () => {
  it('beats the model and a constant on held-out rows when the residual follows a covariate', () => {
    const result = check((r) => 0.2 * (r - 0.25))
    expect(result.cartridgesHeldOut?.overall).toMatchObject({
      beatsPhysics: true,
      beatsConstant: true,
    })
    expect(result.leaveOneSourceOut?.overall).toMatchObject({
      beatsPhysics: true,
      beatsConstant: true,
    })
    expect(result.leaveOneSourceOut?.sources).toBe(3)
    // 3 independent validation rows: too few to print
    expect(result.cartridgesHeldOut?.bySourceClass).not.toHaveProperty('independent')
  })

  it('beats only the model, not a constant, when the residual is a constant shift', () => {
    const result = check(() => 0.03)
    expect(result.cartridgesHeldOut?.overall).toMatchObject({
      beatsPhysics: true,
      beatsConstant: false,
    })
  })

  it('beats neither when the residual is noise', () => {
    const result = check(() => 0)
    expect(result.cartridgesHeldOut?.overall).toMatchObject({
      beatsPhysics: false,
      beatsConstant: false,
    })
  })
})

describe('boost', () => {
  it('splits off a category held by fewer than 1 in 32 rows', () => {
    const x = Array.from({ length: 1000 }, (_, i) => [i < 25 ? 0 : 1])
    const g = boost(
      x,
      x.map(([v]) => (v === 0 ? 1 : 0)),
    )
    expect(g([0])).toBeGreaterThan(0.9)
    expect(g([1])).toBeLessThan(0.1)
  })
})
