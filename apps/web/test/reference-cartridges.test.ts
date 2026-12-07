import { describe, expect, it } from 'vitest'
import { cartridgeDimensions } from '../src/lib/reference-cartridges.ts'

describe('cartridgeDimensions', () => {
  it('extracts L3, L6, R1, P1 and G1 from cartridge-side C.I.P. values', () => {
    expect(
      cartridgeDimensions({
        id: '9-mm-luger',
        name: '9 mm Luger',
        values: [
          { side: 'chamber', symbol: 'L3', quantity: 'length', value: 19.35 },
          { side: 'cartridge', symbol: 'L3', quantity: 'length', value: 19.15 },
          { side: 'cartridge', symbol: 'L6', quantity: 'length', value: 29.69 },
          { side: 'cartridge', symbol: 'R1', quantity: 'length', value: 9.96 },
          { side: 'cartridge', symbol: 'P1', quantity: 'length', value: 9.93 },
          { side: 'cartridge', symbol: 'G1', quantity: 'length', value: 9.03 },
        ],
      }),
    ).toEqual({
      id: '9-mm-luger',
      name: '9 mm Luger',
      caseLengthMm: 19.15,
      cartridgeLengthMm: 29.69,
      rimDiameterMm: 9.96,
      baseDiameterMm: 9.93,
      bulletDiameterMm: 9.03,
    })
  })

  it('returns undefined when L3 or head diameter is missing', () => {
    expect(
      cartridgeDimensions({
        id: 'incomplete',
        name: 'Incomplete',
        values: [{ side: 'cartridge', symbol: 'L6', quantity: 'length', value: 50 }],
      }),
    ).toBeUndefined()
  })
})
