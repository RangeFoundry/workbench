import { describe, expect, it } from 'vitest'
import { conformalMinGroups, conformalUpperBound, InputError } from '../src/index.ts'

describe('conformalMinGroups', () => {
  it('returns the exact smallest group count at 0.5, 0.8, 0.9, 0.95 and near-1 levels in O(1)', () => {
    expect(conformalMinGroups(0.5)).toBe(1)
    expect(conformalMinGroups(0.8)).toBe(4)
    expect(conformalMinGroups(0.9)).toBe(9)
    expect(conformalMinGroups(0.95)).toBe(19)
    expect(conformalMinGroups(1 - 1e-12)).toBe(1000022122209)
    expect(conformalMinGroups(1 - 1e-15)).toBe(1000799917193443)
    expect(conformalUpperBound([[0.1]], 1 - 1e-15)).toBeNull()
  })

  it('refuses a level outside (0, 1)', () => {
    for (const bad of [0, 1, -0.1, 1.1, Number.NaN, Number.POSITIVE_INFINITY])
      expect(() => conformalMinGroups(bad)).toThrow(InputError)
  })
})

describe('conformalUpperBound quantiles and weights', () => {
  it('reduces to split conformal when each group holds one score and returns null below the minimum', () => {
    const nine = [0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45].map((x) => [x])
    expect(conformalUpperBound(nine.slice(0, 8), 0.9)).toBeNull()
    expect(conformalUpperBound(nine, 0.9)).toBe(0.45)
    // empty groups do not count toward the group minimum
    expect(conformalUpperBound([...nine.slice(0, 8), [], []], 0.9)).toBeNull()
    // 19 singleton groups at 0.9: rank ceil(0.9 * 20) = 18th order statistic
    const nineteen = Array.from({ length: 19 }, (_, i) => [(i + 1) * 0.02])
    expect(conformalUpperBound(nineteen, 0.9)).toBeCloseTo(0.36, 12)
    expect(conformalUpperBound(nineteen.slice(0, 18), 0.95)).toBeNull()
    expect(conformalUpperBound(nineteen, 0.95)).toBeCloseTo(0.38, 12)
    // 24 singletons at 0.56: 14 / 25 === 0.56 even though 0.56 * 25 > 14 in float64
    const twentyFour = Array.from({ length: 24 }, (_, i) => [i + 1])
    expect(conformalUpperBound(twentyFour, 0.56)).toBe(14)
  })

  it('weights every group equally so a large low-residual group does not pull down the bound', () => {
    const hugeLow = Array.from({ length: 1000 }, () => -0.2)
    const others = [0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4].map((x) => [x])
    expect(conformalUpperBound([hugeLow, ...others], 0.9)).toBe(0.4)
  })

  it('handles tied scores right-continuously', () => {
    const groups: number[][] = [...Array.from({ length: 8 }, () => [0.1]), [0.1, 0.2], [0.2, 0.5]]
    expect(conformalUpperBound(groups, 0.8)).toBe(0.2)
  })
})

describe('conformalUpperBound coverage and refusals', () => {
  it('guarantees leave-one-group-out group-mean coverage at least the nominal level', () => {
    const groups = [
      [-0.05, 0.02, 0.08],
      [0.01, 0.12],
      [0.04, 0.04, 0.22, 0.35],
      [-0.1, -0.02],
      [0.15, 0.18, 0.19],
      [0.07],
      [0.03, 0.11, 0.29],
      [0.09, 0.14],
      [-0.04, 0.25, 0.31],
      [0.06, 0.21],
      [0.12, 0.42],
    ]
    for (const level of [0.8, 0.9]) {
      let groupCoverageSum = 0
      for (let k = 0; k < groups.length; k++) {
        const q = conformalUpperBound(
          groups.filter((_, i) => i !== k),
          level,
        )
        expect(q).not.toBeNull()
        const held = groups[k] ?? []
        groupCoverageSum += held.filter((s) => s <= (q as number)).length / held.length
      }
      expect(groupCoverageSum / groups.length).toBeGreaterThanOrEqual(level)
    }
  })

  it('refuses non-finite scores even when too few groups are present, and refuses invalid levels', () => {
    expect(() => conformalUpperBound([[0.1, Number.NaN]], 0.9)).toThrow(InputError)
    expect(() => conformalUpperBound([[Number.POSITIVE_INFINITY]], 0.9)).toThrow(InputError)
    expect(() => conformalUpperBound([[0.1]], 1)).toThrow(InputError)
  })
})
