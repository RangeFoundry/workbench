import { degreesOfFreedom, near, positive, probability, velocities } from '@rangefoundry/test-kit'
import { assert, double, integer, pre, property } from 'fast-check'
import { describe, expect, it } from 'vitest'
import { bisect } from '../src/bisect.ts'
import { chiSquareCdf, chiSquareQuantile, chiSquareSurvival } from '../src/chi-square.ts'
import { nth } from '../src/errors.ts'
import { huberCost } from '../src/huber.ts'
import { normalsFrom, seededUniforms } from '../src/random.ts'
import { studentTwoSidedQuantile } from '../src/student-t.ts'
import { grubbsTest, standardDeviationInfluence } from '../src/velocity-outliers.ts'
import { velocityStatistics } from '../src/velocity-statistics.ts'

describe('distribution properties', () => {
  it('inverts the chi-square distribution function by its quantile', () => {
    assert(
      property(probability(), degreesOfFreedom(60), (p, df) => {
        expect(chiSquareCdf(chiSquareQuantile(p, df), df)).toEqual(near(p, { absolute: 1e-9 }))
      }),
    )
  })

  it('splits the chi-square probability into the distribution and survival functions', () => {
    assert(
      property(positive(200), degreesOfFreedom(60), (x, df) => {
        expect(chiSquareCdf(x, df) + chiSquareSurvival(x, df)).toEqual(near(1, { absolute: 1e-12 }))
      }),
    )
    expect(chiSquareCdf(0, 3)).toBe(0)
    expect(chiSquareCdf(-1, 3)).toBe(0)
  })

  it('widens the Student t quantile with the level and narrows it with the degrees of freedom', () => {
    const level = double({ min: 0.01, max: 1 - 1e-15, noNaN: true })
    assert(
      property(level, level, degreesOfFreedom(1000), (a, b, df) => {
        const [lo, hi] = a < b ? [a, b] : [b, a]
        expect(studentTwoSidedQuantile(lo, df)).toBeLessThanOrEqual(studentTwoSidedQuantile(hi, df))
        expect(studentTwoSidedQuantile(hi, df + 1)).toBeLessThanOrEqual(
          studentTwoSidedQuantile(hi, df),
        )
      }),
    )
  })
})

describe('velocity statistics properties', () => {
  it('keeps the mean between the extremes and the spread and deviation under a shift', () => {
    assert(
      property(velocities(2, 30), positive(100), (v, shift) => {
        const s = defined(velocityStatistics(v))
        const moved = defined(velocityStatistics(v.map((x) => x + shift)))
        expect(s.mean).toBeGreaterThanOrEqual(s.min)
        expect(s.mean).toBeLessThanOrEqual(s.max)
        expect(moved.extremeSpread).toEqual(
          near(s.extremeSpread, { relative: 1e-9, absolute: 1e-9 }),
        )
        expect(moved.standardDeviation).toEqual(
          near(defined(s.standardDeviation), { relative: 1e-6, absolute: 1e-6 }),
        )
      }),
    )
  })
})

const width = (i: { lower: number; upper: number }) => i.upper - i.lower

const sdWithout = (v: readonly number[], i: number) =>
  defined(velocityStatistics(v.filter((__, j) => j !== i))?.standardDeviation)

describe('velocity advice properties', () => {
  it('narrows the interval of the mean when a shot at the mean is added', () => {
    assert(
      property(velocities(2, 30), (v) => {
        const s = defined(velocityStatistics(v))
        pre(defined(s.standardDeviation) > 1e-9)
        const after = defined(defined(velocityStatistics([...v, s.mean])).meanInterval)
        expect(width(after)).toBeLessThan(width(defined(s.meanInterval)))
      }),
    )
  })

  it('lowers the standard deviation most by removing the top-ranked shot, the one Grubbs tests', () => {
    assert(
      property(velocities(3, 30), (v) => {
        const s = defined(velocityStatistics(v))
        pre(defined(s.standardDeviation) > 1e-9)
        const top = defined(standardDeviationInfluence(v)[0])
        const lowest = Math.min(...v.map((_, i) => sdWithout(v, i)))
        expect(top.standardDeviationWithout).toEqual(near(lowest, { relative: 1e-12 }))
        const distance = (i: number) => Math.abs(defined(v[i]) - s.mean)
        const tested = defined(grubbsTest(v)).index
        expect(distance(top.index)).toEqual(near(distance(tested), { relative: 1e-9 }))
      }),
    )
  })
})

describe('numeric helpers', () => {
  it('finds the root of an increasing line inside its bracket', () => {
    assert(
      property(probability(), (root) => {
        expect(bisect((x) => x < root, [0, 1], 60, true)).toEqual(near(root, { absolute: 1e-12 }))
      }),
    )
  })

  it('repeats the generator for a seed and stays in [0, 1)', () => {
    assert(
      property(integer({ min: 0, max: 2 ** 32 - 1 }), (seed) => {
        const a = seededUniforms(seed)
        const b = seededUniforms(seed)
        for (let i = 0; i < 20; i++) {
          const x = a()
          expect(x).toBe(b())
          expect(x >= 0 && x < 1).toBe(true)
        }
      }),
    )
  })

  it('turns two uniforms into one normal number, the radius from the first', () => {
    const u = [0.5, 0.25, 0.9, 0]
    let i = 0
    const draw = normalsFrom(() => u[i++] ?? 0)
    // radius sqrt(-2 ln 0.5) at angle pi / 2, then sqrt(-2 ln 0.1) at angle 0
    expect(draw()).toBeCloseTo(0, 12)
    expect(draw()).toBeCloseTo(Math.sqrt(-2 * Math.log(0.1)), 12)
  })

  it('keeps residuals past the Huber count quadratic', () => {
    expect(huberCost([3, 3], { threshold: 1, count: 1 })).toBe(2 * 3 * 1 - 1 + 9)
  })

  it('refuses an index outside the array', () => {
    expect(() => nth([1, 2], 2)).toThrow('index 2 outside an array of 2')
  })
})

function defined<T>(x: T | undefined): T {
  if (x === undefined) throw new Error('expected a value')
  return x
}
