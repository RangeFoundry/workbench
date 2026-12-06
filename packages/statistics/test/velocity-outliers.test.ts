import { describe, expect, it } from 'vitest'
import { grubbsTest, standardDeviationInfluence } from '../src/index.ts'

describe('grubbsTest', () => {
  // alpha 0.05 tables: Harvey, Analytical Chemistry 2.1, Table 16.7.1 (n 3 to 10); GraphPad FAQ 1598, two-sided (n 20)
  it.each([
    [3, 1.155, 3],
    [5, 1.715, 3],
    [10, 2.29, 3],
    [20, 2.71, 2],
  ])('has the published critical value for %i shots', (n, critical, digits) => {
    const v = Array.from({ length: n }, (_, i) => 800 + i)
    // within one unit of the last printed digit: the tables round 1.1543 for 3 shots up to 1.155
    expect(Math.abs((grubbsTest(v)?.critical ?? 0) - critical)).toBeLessThanOrEqual(10 ** -digits)
  })

  it('flags the far shot of 800, 801, 802, 803, 830: G = 22.8 / sqrt(163.7)', () => {
    const advice = grubbsTest([800, 801, 802, 803, 830])
    expect(advice?.index).toBe(4)
    expect(advice?.statistic).toBeCloseTo(1.78201, 5)
    expect(advice?.outlier).toBe(true)
  })

  it('leaves 800, 802, 804, 806, 810 unflagged: G = 5.6 / sqrt(14.8)', () => {
    const advice = grubbsTest([800, 802, 804, 806, 810])
    expect(advice?.index).toBe(4)
    expect(advice?.statistic).toBeCloseTo(1.45565, 5)
    expect(advice?.outlier).toBe(false)
  })

  it('gives no advice below 3 shots or for a string of one velocity', () => {
    expect(grubbsTest([800, 830])).toBeUndefined()
    expect(grubbsTest([700.1, 700.1, 700.1])).toBeUndefined()
    expect(() => grubbsTest([800, 801, Number.NaN])).toThrow('velocitiesNotFinite')
  })
})

describe('standardDeviationInfluence', () => {
  it('ranks the shots of 800, 801, 802, 803, 830 by the deviation of the others', () => {
    const ranked = standardDeviationInfluence([800, 801, 802, 803, 830])
    expect(ranked.map((r) => r.index)).toEqual([4, 0, 1, 2, 3])
    // sqrt(5 / 3) without 830, sqrt(590 / 3) without 800
    expect(ranked[0]?.standardDeviationWithout).toBeCloseTo(1.290994, 6)
    expect(ranked[1]?.standardDeviationWithout).toBeCloseTo(14.023789, 6)
  })

  it('is empty below 3 shots or for a string of one velocity', () => {
    expect(standardDeviationInfluence([800, 830])).toEqual([])
    expect(standardDeviationInfluence([700.1, 700.1, 700.1])).toEqual([])
  })
})
