import type { Powder } from '@rangefoundry/schema'
import { describe, expect, it } from 'vitest'
import { familyPriorPowder, widenedRange } from '../src/family-priors.ts'
import { records } from './fixture.ts'

const sp20 = records.powders.get('fixture-powder-sp20') as Powder
const fixed = sp20.interior as NonNullable<Powder['interior']>

/** A powder of the given family with only its vivacity fitted, and the burn-rate chart positions given. */
function powder(
  id: string,
  vivacity: number,
  family: Pick<Powder, 'propellantBase' | 'grainForm' | 'composition'>,
  positions: number[] = [],
): Powder {
  const { propellantBase: _, grainForm: __, ...rest } = sp20
  return {
    ...rest,
    ...family,
    id,
    interior: { ...fixed, fitted: ['vivacity'], vivacity: { value: vivacity } },
    ...(positions.length > 0 && {
      burnRateCharts: positions.map((position, k) => ({
        chart: { manufacturer: 'fixture-powder', edition: `chart ${k}` },
        position,
      })),
    }),
  }
}

const singleBall = { propellantBase: 'single', grainForm: 'ball' } as const
const doubleExtruded = { propellantBase: 'double', grainForm: 'extruded' } as const
const vivacityOf = (p: Powder | undefined) => p?.interior?.vivacity.value

describe('familyPriorPowder', () => {
  it('pulls the median of its family toward the median of all by five powders, without its own value', () => {
    const target = powder('target', 50, singleBall)
    const others = [
      powder('a', 1, singleBall),
      powder('b', 4, doubleExtruded),
      powder('c', 16, doubleExtruded),
      powder('target', 1000, singleBall),
    ]
    // ln v = (1 * ln 1 + 5 * ln 4) / 6
    expect(vivacityOf(familyPriorPowder(target, others))).toBeCloseTo(3.1748021, 6)
    expect(familyPriorPowder(target, others)?.interior?.gamma).toBe(fixed.gamma)
  })

  it('adds the residuals of its burn-rate chart neighbours, interpolated by position', () => {
    const others = [
      powder('a', 1, doubleExtruded, [4]),
      powder('b', 4, doubleExtruded, [8]),
      powder('c', 16, doubleExtruded),
    ]
    // residuals -ln 4 at 4 and 0 at 8, so -0.75 ln 4 at 5 over the center ln 4
    expect(vivacityOf(familyPriorPowder(powder('t', 50, doubleExtruded, [5]), others))).toBeCloseTo(
      1.4142136,
      6,
    )
  })

  it('takes the median residual of the powders at its own chart position', () => {
    const others = [
      powder('a', 1, doubleExtruded, [4]),
      powder('d', 4, doubleExtruded, [4]),
      powder('b', 4, doubleExtruded, [8]),
    ]
    // residuals -ln 4 and 0 at 4 over the center ln 4
    expect(vivacityOf(familyPriorPowder(powder('t', 50, doubleExtruded, [4]), others))).toBeCloseTo(
      2,
      6,
    )
  })

  it('takes a missing base from nitroglycerin in the composition', () => {
    const glycerin = [{ name: 'Nitroglycerin', cas: '55-63-0', min: 0, max: 40 }]
    const target = powder('t', 50, { grainForm: 'extruded', composition: glycerin })
    const others = [
      powder('x', 1, doubleExtruded),
      powder('y', 16, { propellantBase: 'single', grainForm: 'extruded' }),
      powder('z', 16, { propellantBase: 'single', grainForm: 'extruded' }),
    ]
    // the double base extruded family of x: ln v = (1 * ln 1 + 5 * ln 16) / 6
    expect(vivacityOf(familyPriorPowder(target, others))).toBeCloseTo(10.0793684, 6)
  })

  it('has none without interior parameters or without another powder', () => {
    const { interior: _, ...plain } = powder('t', 1, singleBall)
    expect(familyPriorPowder(plain, [powder('a', 1, singleBall)])).toBeUndefined()
    expect(
      familyPriorPowder(powder('t', 1, singleBall), [powder('t', 2, singleBall)]),
    ).toBeUndefined()
  })
})

describe('widenedRange', () => {
  it('holds every printed pressure within the error of the model and never narrows', () => {
    const range = widenedRange({ low: 100, high: 200 }, 0.5)
    expect(range.low).toBeCloseTo(66.6666667, 6)
    expect(range.high).toBe(400)
    expect(widenedRange({ low: 100, high: 200 }, 0)).toEqual({ low: 100, high: 200 })
  })

  it('has no upper end from an error of 1', () => {
    expect(widenedRange({ low: 100, high: 200 }, 1)).toEqual({ low: 50, high: Infinity })
  })

  it('refuses an error that would narrow it', () => {
    expect(() => widenedRange({ low: 100, high: 200 }, -0.1)).toThrow(RangeError)
    expect(() => widenedRange({ low: 100, high: 200 }, Number.NaN)).toThrow(RangeError)
  })
})
