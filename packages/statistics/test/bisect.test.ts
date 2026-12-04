import { describe, expect, it } from 'vitest'
import { bisect } from '../src/bisect.ts'

const below = (x: number) => x < Math.SQRT2

describe('shared bisection loop', () => {
  it('without the stop rule finds the root', () => {
    const x = bisect(below, [1, 2], 200, false)
    expect(Math.abs(x - Math.SQRT2)).toBeLessThanOrEqual(Number.EPSILON * 2)
  })

  it('with the stop rule ends at the same root', () => {
    expect(bisect(below, [1, 2], 200, true)).toBe(bisect(below, [1, 2], 200, false))
  })

  it('returns the midpoint of the bracket left after the iteration cap', () => {
    // root 0.3 in [0, 1]: 0.5 false, 0.25 true, so [0.25, 0.5] and its midpoint
    expect(bisect((x) => x < 0.3, [0, 1], 2, true)).toBe(0.375)
    expect(bisect((x) => x < 0.3, [0, 1], 0, false)).toBe(0.5)
  })

  it('moves the upper end on a false predicate', () => {
    expect(bisect(() => false, [0, 1], 10, false)).toBe(1 / 2 ** 11)
  })
})
