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
/** `p` with its energy fitted too, at `value`. */
const withEnergy = (p: Powder, value: number): Powder => ({
  ...p,
  interior: {
    ...(p.interior as NonNullable<Powder['interior']>),
    fitted: ['vivacity', 'energy'],
    energy: { value },
  },
})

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

  it('interpolates the values of its burn-rate chart neighbours by position', () => {
    const others = [
      powder('a', 1, doubleExtruded, [4]),
      powder('b', 4, doubleExtruded, [8]),
      powder('c', 16, doubleExtruded),
    ]
    // ln 1 at 4 and ln 4 at 8, so 0.25 ln 4 at 5; offsets -ln 4 and ln 4 cancel
    expect(vivacityOf(familyPriorPowder(powder('t', 50, doubleExtruded, [5]), others))).toBeCloseTo(
      Math.SQRT2,
      6,
    )
  })

  it('takes the median of the powders at its own chart position, plus its family offset', () => {
    const others = [
      powder('a', 1, doubleExtruded, [4]),
      powder('d', 16, doubleExtruded, [4]),
      powder('b', 64, doubleExtruded, [10]),
    ]
    // ln 4 at position 4; offsets from the others' chart values -ln 16, ln 16, ln 16
    expect(vivacityOf(familyPriorPowder(powder('t', 50, doubleExtruded, [4]), others))).toBeCloseTo(
      64,
      6,
    )
  })

  it('pulls its family offset toward the offset of all by five powders', () => {
    const singleExtruded = { propellantBase: 'single', grainForm: 'extruded' } as const
    const others = [
      powder('a', 1, singleExtruded, [1]),
      powder('b', 4, doubleExtruded, [2]),
      powder('c', 64, singleExtruded, [3]),
    ]
    // ln 4 at position 2; offsets -ln 4 and ln 16 of the family, -ln 2 of b: ln 4 + (2 ln 2 - 5 ln 2) / 7
    expect(vivacityOf(familyPriorPowder(powder('t', 50, singleExtruded, [2]), others))).toBeCloseTo(
      2.9719886,
      6,
    )
  })
})

describe('familyPriorPowder without a chart', () => {
  it('has none without interior parameters or without another powder', () => {
    const { interior: _, ...plain } = powder('t', 1, singleBall)
    expect(familyPriorPowder(plain, [powder('a', 1, singleBall)])).toBeUndefined()
    expect(
      familyPriorPowder(powder('t', 1, singleBall), [powder('t', 2, singleBall)]),
    ).toBeUndefined()
  })

  it('takes the energy from its family, not from the charts', () => {
    const others = [
      withEnergy(powder('a', 1, doubleExtruded, [4]), 3e6),
      withEnergy(powder('b', 4, doubleExtruded, [8]), 5e6),
    ]
    const target = withEnergy(powder('t', 50, doubleExtruded, [4]), 9e9)
    // the geometric mean of 3 MJ/kg and 5 MJ/kg at one gamma, where the chart would give 3 MJ/kg
    expect(familyPriorPowder(target, others)?.interior?.energy.value).toBeCloseTo(3872983.346, 2)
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
})

describe('widenedRange', () => {
  it('holds every printed pressure within the error of the model and never narrows', () => {
    const range = widenedRange({ low: 100, high: 200 }, 0.5)
    expect(range.low).toBeCloseTo(66.6666667, 6)
    expect(range.high).toBe(400)
    expect(widenedRange({ low: 100, high: 200 }, 0)).toEqual({ low: 100, high: 200 })
    expect(() => widenedRange({ low: -10, high: 200 }, 0.5)).toThrow(RangeError)
  })

  it('has no upper end from an error of 1', () => {
    expect(widenedRange({ low: 100, high: 200 }, 1)).toEqual({ low: 50, high: Infinity })
  })

  it('refuses an error that would narrow it', () => {
    expect(() => widenedRange({ low: 100, high: 200 }, -0.1)).toThrow(RangeError)
    expect(() => widenedRange({ low: 100, high: 200 }, Number.NaN)).toThrow(RangeError)
  })
})
