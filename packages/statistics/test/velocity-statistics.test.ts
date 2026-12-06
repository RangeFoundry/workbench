import { describe, expect, it } from 'vitest'
import { InputError, meanShotsNeeded, shotsNeeded, velocityStatistics } from '../src/index.ts'
import { normalsFrom, seededUniforms } from '../src/random.ts'

const normals = (seed: number) => normalsFrom(seededUniforms(seed))

const defined = <T>(x: T | undefined): T => {
  if (x === undefined) throw new Error('expected a value')
  return x
}

/** The relative half-width of the standard deviation interval of `n` evenly spread velocities. */
const halfWidthAt = (n: number) => {
  const s = defined(velocityStatistics(Array.from({ length: n }, (_, k) => k - n / 2 + 0.5)))
  const sd = defined(s.standardDeviation)
  const i = defined(s.standardDeviationInterval)
  return (i.upper - i.lower) / 2 / sd
}

describe('velocityStatistics', () => {
  it('gives the mean, the n - 1 standard deviation and the extreme spread', () => {
    const s = defined(velocityStatistics([790, 800, 810, 800]))
    expect(s.count).toBe(4)
    expect(s.mean).toBe(800)
    expect(s.standardDeviation).toBeCloseTo(Math.sqrt(200 / 3), 12)
    expect(s.extremeSpread).toBe(20)
    expect(s.min).toBe(790)
    expect(s.max).toBe(810)
    expect(s.confidenceLevel).toBe(0.95)
  })

  it('gives the interval from the chi-square table values of 9 degrees of freedom', () => {
    // 10 shots, s = 1: sqrt(9 / 19.0228) and sqrt(9 / 2.7004) (chi-square table, 0.975 and 0.025)
    const v = [-1.5, -1.2, -0.8, -0.5, -0.2, 0.2, 0.5, 0.8, 1.2, 1.5]
    const s = defined(velocityStatistics(v))
    const sd = defined(s.standardDeviation)
    const i = defined(s.standardDeviationInterval)
    expect(i.lower / sd).toBeCloseTo(0.68781, 4)
    expect(i.upper / sd).toBeCloseTo(1.82559, 4)
    // a lower level is a narrower interval inside the wider one
    const j = defined(defined(velocityStatistics(v, 0.9)).standardDeviationInterval)
    expect(j.lower).toBeGreaterThan(i.lower)
    expect(j.upper).toBeLessThan(i.upper)
  })

  it('leaves out what the shot count does not support', () => {
    expect(velocityStatistics([])).toBeUndefined()
    const one = defined(velocityStatistics([800]))
    expect(one.standardDeviation).toBeUndefined()
    expect(one.extremeSpread).toBe(0)
    const two = defined(velocityStatistics([800, 802]))
    expect(two.standardDeviation).toBeDefined()
    expect(two.standardDeviationInterval).toBeUndefined()
    expect(defined(velocityStatistics([800, 802, 801])).standardDeviationInterval).toBeDefined()
  })

  it('rejects a level outside (0, 1) and a velocity that is not finite', () => {
    expect(() => velocityStatistics([1, 2, 3], 1)).toThrow(InputError)
    expect(() => velocityStatistics([1, 2, 3], 0)).toThrow(InputError)
    expect(() => velocityStatistics([1, Number.NaN])).toThrow(InputError)
  })

  it('names the field it rejects and accepts a level just inside (0, 1)', () => {
    for (const level of [0, 1, 1.5, -0.5])
      expect(() => velocityStatistics([1, 2, 3], level)).toThrow('confidenceLevelOutsideUnit')
    expect(() => velocityStatistics([1, Number.POSITIVE_INFINITY])).toThrow('velocitiesNotFinite')
    expect(defined(velocityStatistics([1, 2, 3], 0.999)).standardDeviationInterval).toBeDefined()
  })
})

describe('velocityStatistics: interval of the mean', () => {
  it('gives the interval of the mean from the Student t table value of 3 degrees of freedom', () => {
    // 800 +- 3.18245 sqrt(200 / 3) / 2 (t table, 0.975, 3 degrees of freedom)
    const i = defined(defined(velocityStatistics([790, 800, 810, 800])).meanInterval)
    expect(i.lower).toBeCloseTo(787.00772, 4)
    expect(i.upper).toBeCloseTo(812.99228, 4)
    expect(velocityStatistics([800])?.meanInterval).toBeUndefined()
    // 2 shots, 1 degree of freedom: 801 +- 12.7062 sqrt(2) / sqrt(2)
    const two = defined(defined(velocityStatistics([800, 802])).meanInterval)
    expect(two.lower).toBeCloseTo(801 - 12.7062, 3)
    expect(two.upper).toBeCloseTo(801 + 12.7062, 3)
  })
})

describe('velocityStatistics: interval coverage', () => {
  // seeded normal strings: the interval holds its level at every shot count
  it.each([
    [0.95, 3],
    [0.95, 5],
    [0.95, 10],
    [0.95, 30],
    [0.9, 5],
    [0.9, 10],
  ])('covers the true SD at level %f over seeded normal strings of %i shots', (level, n) => {
    const sigma = 4
    const seeds = 1500
    let covered = 0
    for (let seed = 1; seed <= seeds; seed++) {
      const draw = normals(seed * 1000 + n)
      const v = Array.from({ length: n }, () => 800 + sigma * draw())
      const i = defined(defined(velocityStatistics(v, level)).standardDeviationInterval)
      if (i.lower <= sigma && sigma <= i.upper) covered++
    }
    // three binomial standard deviations around the level
    expect(Math.abs(covered / seeds - level)).toBeLessThan(
      3 * Math.sqrt((level * (1 - level)) / seeds),
    )
  })
})

describe('shotsNeeded', () => {
  it.each([
    [0.5, 0.9, 9],
    [0.5, 0.95, 12],
    [0.3, 0.9, 19],
    [0.3, 0.95, 26],
    [0.2, 0.9, 38],
    [0.2, 0.95, 53],
  ])('relative half-width %f at level %f needs %i shots', (width, level, n) => {
    expect(shotsNeeded(width, level)).toBe(n)
  })

  it('is the first shot count that is narrow enough, and 95 % by default', () => {
    const n = shotsNeeded(0.25)
    expect(halfWidthAt(n)).toBeLessThanOrEqual(0.25)
    expect(halfWidthAt(n - 1)).toBeGreaterThan(0.25)
  })

  it('searches up to the shot limit when doubling would pass it', () => {
    const n = shotsNeeded(0.01, 0.999991)
    expect(n).toBeGreaterThan(98_304)
    expect(n).toBeLessThanOrEqual(100_000)
  })

  it('starts at 3 shots for a wide interval and refuses a width it cannot search', () => {
    expect(shotsNeeded(100)).toBe(3)
    expect(() => shotsNeeded(0.001)).toThrow(InputError)
    expect(() => shotsNeeded(0.2, 1)).toThrow(InputError)
  })

  it('names the field it rejects', () => {
    for (const level of [0, 1, 1.5, -0.5])
      expect(() => shotsNeeded(0.2, level)).toThrow('confidenceLevelOutsideUnit')
    expect(() => shotsNeeded(0.009)).toThrow('relativeHalfWidthBelowMinimum')
    expect(shotsNeeded(0.01)).toBeGreaterThan(3)
    // 0.01 at this level needs more than the 100 000 shots the search covers
    expect(() => shotsNeeded(0.01, 1 - 1e-9)).toThrow('relativeHalfWidthOutOfReach')
  })
})

describe('meanShotsNeeded', () => {
  // t table at 0.975 over sqrt(n), at n and n - 1: 0.92485, 1.04943 (7); 0.49728, 0.51415 (18); 0.24979, 0.25185 (64)
  it.each([
    [1, 7],
    [0.5, 18],
    [0.25, 64],
  ])('relative half-width %f at 95 %% needs %i shots', (width, n) => {
    expect(meanShotsNeeded(width)).toBe(n)
  })

  it('starts at 2 shots for a wide interval and refuses what it cannot search', () => {
    // 12.7062 / sqrt(2) = 8.98464
    expect(meanShotsNeeded(9)).toBe(2)
    expect(meanShotsNeeded(8.9)).toBe(3)
    expect(() => meanShotsNeeded(0.009)).toThrow('relativeHalfWidthBelowMinimum')
    expect(() => meanShotsNeeded(0.5, 1)).toThrow('confidenceLevelOutsideUnit')
    expect(() => meanShotsNeeded(0.01, 1 - 1e-9)).toThrow('relativeHalfWidthOutOfReach')
  })
})
