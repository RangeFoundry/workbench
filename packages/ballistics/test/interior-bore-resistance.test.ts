import { describe, expect, it } from 'vitest'
import {
  boreArea,
  cartridgeBulletDiameterMm,
  cartridgeGrooveDiameterMm,
  rampAtJump,
  recordBoreArea,
  recordResistance,
} from '../src/index.ts'
import { boreResistance, oversizePercent } from '../src/interior/bore-resistance.ts'

const c = { bulletDiameterMm: 7.85, boreAreaMm2: 47.51, grooveDiameterMm: 7.82 }
const terms = { stress: 0.42e6, oversize: 1.3, engraving: 0.89 }

describe('bore-resistance law of the load-table fit', () => {
  it('takes the oversize over Z in percent, 0 when negative, none without Z or above 5 %', () => {
    expect(oversizePercent(c)).toBeCloseTo((100 * 0.03) / 7.82, 12)
    expect(oversizePercent({ ...c, bulletDiameterMm: 7.8 })).toBe(0)
    expect(oversizePercent({ ...c, bulletDiameterMm: 9 })).toBeUndefined()
    expect(oversizePercent({ bulletDiameterMm: 7.85 })).toBeUndefined()
    expect(oversizePercent({ bulletDiameterMm: 10.5, grooveDiameterMm: 10 })).toBe(5)
  })

  it('gives friction from the side area and engraving falling to 0 over the bearing length', () => {
    const r = boreResistance(terms, c, 30, 30e6)
    const o = (100 * 0.03) / 7.82
    expect(r?.friction).toBeCloseTo(((0.42e6 * Math.PI * 7.85 * 30) / 47.51) * (1 + 1.3 * o), 6)
    expect(r?.engraving).toEqual([
      { travel: 0, pressure: 0.89 * 30e6 },
      { travel: 0.03, pressure: 0 },
    ])
  })

  it('leaves a term out at 0 and gives nothing when both are 0', () => {
    const noEngraving = boreResistance({ ...terms, engraving: 0 }, c, 30, 30e6)
    expect(noEngraving?.engraving).toBeUndefined()
    expect(noEngraving?.friction).toBeGreaterThan(0)
    const noFriction = boreResistance({ ...terms, stress: 0 }, c, 30, 30e6)
    expect(noFriction?.friction).toBeUndefined()
    expect(noFriction?.engraving).toHaveLength(2)
    expect(boreResistance({ stress: 0, oversize: 1.3, engraving: 0 }, c, 30, 30e6)).toBeUndefined()
  })
})

describe('bore area', () => {
  it('takes the area Q, else the circle of the mean of F and Z, else the circle of F', () => {
    expect(boreArea({ area: 47.51, boreDiameter: 7.62, grooveDiameter: 7.82 })).toBe(47.51)
    expect(boreArea({ boreDiameter: 7.62, grooveDiameter: 7.82 })).toBeCloseTo((Math.PI / 4) * 7.72 ** 2, 12)
    expect(boreArea({ boreDiameter: 7.62 })).toBeCloseTo((Math.PI / 4) * 7.62 ** 2, 12)
  })
})

describe('record bore area', () => {
  it('applies to the land diameter it describes, not to another bore diameter', () => {
    expect(recordBoreArea(47.51, 7.82, 7.82)).toBe(47.51)
    expect(recordBoreArea(47.51, 7.82, 7.82 * (1 + 1e-9))).toBe(47.51)
    expect(recordBoreArea(47.51, 7.82, 7.9)).toBeUndefined()
  })
  it('stays where the record has no land diameter or no bore diameter is known', () => {
    expect(recordBoreArea(47.51, undefined, 7.9)).toBe(47.51)
    expect(recordBoreArea(47.51, 7.82, undefined)).toBe(47.51)
    expect(recordBoreArea(undefined, 7.82, 7.82)).toBeUndefined()
  })
})

describe('bore resistance of a record for a run', () => {
  const law = {
    interior: { resistance: { stress: { value: 4.2 }, oversize: 1.3, engraving: 0.89 } },
  }
  const run = {
    boreDiameter: 7.62e-3,
    boreArea: 47.51e-6,
    startPressure: 30e6,
    cartridge: { g1: 7.85, z: 7.82 },
    bulletLengthMm: 30,
  }

  it('gives nothing and misses nothing for a record without the law', () => {
    expect(recordResistance({}, run)).toEqual({ missing: [] })
    expect(recordResistance({ interior: {} }, run)).toEqual({ missing: [] })
  })

  it('names what the run lacks', () => {
    const { cartridge: _, bulletLengthMm: __, ...bare } = run
    expect(recordResistance(law, bare)).toEqual({
      missing: ['cartridgeRecord', 'bulletLength'],
    })
    expect(recordResistance(law, { ...run, bulletLengthMm: undefined })).toEqual({
      missing: ['bulletLength'],
    })
    expect(recordResistance(law, { ...run, cartridge: undefined })).toEqual({
      missing: ['cartridgeRecord'],
    })
  })

  it('converts the record and the run to the law: stress from bar, area to mm2, G1 or the bore', () => {
    expect(recordResistance(law, run)).toEqual({
      resistance: boreResistance(terms, c, 30, 30e6),
      missing: [],
    })
    const noG1 = recordResistance(law, { ...run, cartridge: { z: 7.82 } }).resistance
    expect(noG1).toEqual(boreResistance(terms, { ...c, bulletDiameterMm: 7.62 }, 30, 30e6))
  })
})

/** One value of a cartridge record. */
const cartridgeValue = (side: string, symbol: string, value?: number) => ({ side, symbol, value })

describe('G1 and Z of a cartridge record', () => {
  const cartridge = {
    values: [
      cartridgeValue('cartridge', 'G1', 7.9),
      cartridgeValue('cartridge', 'G1', 7.85),
      cartridgeValue('chamber', 'Z', 7.82),
      cartridgeValue('chamber', 'Z', 7.9),
    ],
  }

  it('takes the smallest cartridge-side G1 and the first chamber Z of the CIP sheet', () => {
    expect(cartridgeBulletDiameterMm(cartridge)).toBe(7.85)
    expect(cartridgeGrooveDiameterMm(cartridge)).toBe(7.82)
  })

  it('gives none without a value', () => {
    const none = { values: [cartridgeValue('chamber', 'Z')] }
    expect(cartridgeBulletDiameterMm(none)).toBeUndefined()
    expect(cartridgeGrooveDiameterMm(none)).toBeUndefined()
  })
})

it('moves an engraving ramp to the jump, to 0 for a bullet jammed into the lands, the friction kept', () => {
  const ramp = {
    friction: 5e6,
    engraving: [
      { travel: 0, pressure: 4e7 },
      { travel: 0.004, pressure: 0 },
    ],
  }
  expect(rampAtJump(ramp, 0.001)).toEqual({
    friction: 5e6,
    engraving: [
      { travel: 0.001, pressure: 4e7 },
      { travel: 0.005, pressure: 0 },
    ],
  })
  expect(rampAtJump(ramp, -0.0005)).toEqual(ramp)
  // a ladder step moves the run's ramp from the run's jump to its own
  expect(rampAtJump(rampAtJump(ramp, 0.001), 0.0002)?.engraving?.[1]?.travel).toBeCloseTo(0.0042, 12)
  expect(rampAtJump(ramp, undefined)).toBe(ramp)
  expect(rampAtJump({ friction: 5e6 }, 0.001)).toEqual({ friction: 5e6 })
})
