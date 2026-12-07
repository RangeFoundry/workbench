import { readFileSync } from 'node:fs'
import { interior, recordResistance } from '@rangefoundry/ballistics'
import { powder } from '@rangefoundry/schema'
import { interiorBody } from '@rangefoundry/use-cases'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { interiorRequest, rampAtJump } from '../src/lib/interior-request.ts'
import { tuneActionKey, tuneBaseKey, tuneLoadKey, writeTuneLoad } from '../src/lib/powder-tune.ts'
import { readTuneAction, readTuneBase, readTuneLoad, readTuneTable } from '../src/lib/tune-load.ts'
import { fixtureInterior } from './fixtures/load.ts'

beforeEach(() => {
  const store = new Map<string, string>()
  vi.stubGlobal('sessionStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
  })
})
afterEach(() => vi.unstubAllGlobals())

const values = { ...fixtureInterior, boreArea: undefined }
const record = JSON.parse(
  readFileSync(
    new URL('../../../tooling/test-kit/records/powders/fixture-powder-fp40.json', import.meta.url),
    'utf8',
  ),
)
// the record names its source by id; the schema needs a title and origin
record.provenance.sources[0].title = 'Synthetic test data'
record.provenance.sources[0].origin = 'public'
const demo = powder.parse(record)

it('hands the tuning route the load the workbench runs, as its run parses it', () => {
  const { body } = interiorRequest({ values, powder: undefined, boreArea: 4.7e-5 })
  writeTuneLoad('user:a', body.load)
  expect(readTuneLoad('user:a')).toStrictEqual(interiorBody.parse(body).load)
  expect(readTuneLoad('user:b')).toBeUndefined()
})

it('hands the CIP table of the cartridge record with the load, and removes it with the load', () => {
  const { body } = interiorRequest({ values, powder: undefined })
  writeTuneLoad('user:a', body.load, undefined, 'IV')
  expect(readTuneTable('user:a')).toBe('IV')
  writeTuneLoad('user:a', undefined, undefined, 'IV')
  expect(readTuneTable('user:a')).toBeUndefined()
})

it('hands the action of the linked firearm with the load, and removes it with the load', () => {
  const { body } = interiorRequest({ values, powder: undefined })
  writeTuneLoad('user:a', body.load, undefined, 'I', undefined, 'revolver')
  expect(readTuneAction('user:a')).toBe('revolver')
  writeTuneLoad('user:a', body.load, undefined, 'I')
  expect(readTuneAction('user:a')).toBeUndefined()
  writeTuneLoad('user:a', undefined, undefined, 'I', undefined, 'revolver')
  expect(readTuneAction('user:a')).toBeUndefined()
  sessionStorage.setItem(tuneActionKey('user:a'), JSON.stringify('cannon'))
  expect(readTuneAction('user:a')).toBeUndefined()
})

it('removes the load of an edit not saved, and refuses one the run would refuse', () => {
  const { body } = interiorRequest({ values, powder: undefined })
  writeTuneLoad('user:a', body.load)
  writeTuneLoad('user:a', undefined)
  expect(readTuneLoad('user:a')).toBeUndefined()
  sessionStorage.setItem(tuneLoadKey('user:a'), '{"charge":"x"}')
  expect(readTuneLoad('user:a')).toBeUndefined()
})

it('takes the bore area of the record for an empty field, the typed one first', () => {
  expect(
    interiorRequest({ values, powder: undefined, boreArea: 4.7e-5 }).body.load.chamber.boreArea,
  ).toBe(4.7e-5)
  const typed = { ...values, boreArea: 4.6e-5 }
  expect(
    interiorRequest({ values: typed, powder: undefined, boreArea: 4.7e-5 }).body.load.chamber
      .boreArea,
  ).toBe(4.6e-5)
})

it('leaks through the cylinder gap from where the base leaves the cylinder, and a typed leak area replaces it', () => {
  const revolver = { ...values, boreDiameter: 8.84e-3, travel: 0.11149 }
  const cylinderGap = { gap: 1e-4, exit: 0.01639 }
  expect(
    interiorRequest({ values: revolver, powder: undefined, cylinderGap }).body.load.leakage
      ?.area[0],
  ).toEqual({ travel: 0.01639, area: 0 })
  const typed = { ...revolver, leakArea: 1e-6 }
  expect(
    interiorRequest({ values: typed, powder: undefined, cylinderGap }).body.load.leakage,
  ).toEqual({
    area: [
      { travel: 0, area: 1e-6 },
      { travel: 0.11149, area: 1e-6 },
    ],
  })
  expect('leakage' in interiorRequest({ values: revolver, powder: undefined }).body.load).toBe(
    false,
  )
})

it('lays the bore resistance a link carried over a missing powder record', () => {
  const linked = { bulkDensity: 900, boreFriction: 2e7 }
  const r = interiorRequest({ values, powder: undefined, linked })
  expect(r.bulkDensity).toBe(900)
  expect(r.missing).toEqual([])
  expect(r.body.load.resistance).toBeDefined()
})

it('hands over the powder record with the load, and nothing for a damaged one', () => {
  const { body } = interiorRequest({ values, powder: demo })
  writeTuneLoad('user:a', body.load, demo)
  expect(readTuneBase('user:a')).toStrictEqual(demo)
  expect(readTuneBase('user:b')).toBeUndefined()
  sessionStorage.setItem(tuneBaseKey('user:a'), '{"name":"no id"}')
  expect(readTuneBase('user:a')).toBeUndefined()
  sessionStorage.setItem(tuneBaseKey('user:a'), '{')
  sessionStorage.setItem(tuneLoadKey('user:a'), '{')
  expect(readTuneBase('user:a')).toBeUndefined()
  expect(readTuneLoad('user:a')).toBeUndefined()
})

it('reads nothing handed over where session storage is blocked', () => {
  const blocked = () => {
    throw new DOMException('Blocked.', 'SecurityError')
  }
  vi.stubGlobal('sessionStorage', { getItem: blocked })
  expect(readTuneLoad('user:a')).toBeUndefined()
  expect(readTuneBase('user:a')).toBeUndefined()
})

it("applies the powder record's bore resistance with the loaded cartridge's groove diameter", () => {
  const cartridge = { id: '308-win', g1: 7.85 }
  const r = interiorRequest({
    values,
    powder: demo,
    cartridge,
    groove: { id: '308-win', z: 7.82 },
    bulletLength: 30,
  })
  const { load } = r.body
  const law = recordResistance(demo, {
    boreDiameter: load.chamber.boreDiameter,
    boreArea: load.chamber.boreArea,
    startPressure: load.startPressure,
    cartridge: { g1: 7.85, z: 7.82 },
    bulletLengthMm: 30,
  })
  expect(r.missing).toEqual([])
  expect(load.resistance?.friction).toBeGreaterThan(0)
  expect(load.resistance?.friction).toBe(law.resistance?.friction)
})

it('names the groove diameter of a cartridge record not loaded yet, and runs without the law', () => {
  const r = interiorRequest({
    values,
    powder: demo,
    cartridge: { id: '308-win', g1: 7.85 },
    groove: { id: '223-rem', z: 5.69 },
    bulletLength: 30,
  })
  expect(r.missing).toEqual(['grooveNotLoaded'])
  expect(r.body.load.resistance).toBeUndefined()
})

it("hands a typed Pmax over as the pressure limit and a typed bulk density over the record's", () => {
  const sensitive = { ...demo, bulkDensity: { value: 0.95 } }
  const r = interiorRequest({
    values,
    powder: sensitive,
    pressureLimit: 3.6e8,
    bulkDensity: 880,
  })
  expect(r.body.pressureLimit).toBe(3.6e8)
  expect(r.bulkDensity).toBe(880)
  const plain = interiorRequest({ values, powder: sensitive })
  expect(plain.body).not.toHaveProperty('pressureLimit')
  expect(plain.bulkDensity).toBeCloseTo(950, 9)
})

it('lets a typed bore friction replace the friction of the law', () => {
  const r = interiorRequest({ values: { ...values, boreFriction: 3e7 }, powder: demo })
  expect(r.body.load.resistance?.friction).toBe(3e7)
})

it("takes the record's bulk density and temperature sensitivity", () => {
  const sensitive = {
    ...demo,
    bulkDensity: { value: 0.95 },
    temperatureSensitivity: {
      reference: { value: 294.15 },
      cold: { value: 0.001 },
      hot: { value: 0.002 },
    },
  }
  const r = interiorRequest({ values, powder: sensitive })
  expect(r.bulkDensity).toBeCloseTo(950, 9)
  expect(r.body.load.propellant.temperatureSensitivity).toEqual({
    reference: 294.15,
    cold: 0.001,
    hot: 0.002,
  })
  // the demo powder has none of its own: it takes the default of its grain form, extruded
  expect(demo.temperatureSensitivity).toBeUndefined()
  expect(
    interiorRequest({ values, powder: demo }).body.load.propellant.temperatureSensitivity,
  ).toMatchObject({ hot: 0.001, cold: 0.001 })
})

it('sends no bore resistance without a powder record or a link', () => {
  const r = interiorRequest({ values, powder: undefined })
  expect(r.bulkDensity).toBeUndefined()
  expect(r.body.load.resistance).toBeUndefined()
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
  expect(rampAtJump(rampAtJump(ramp, 0.001), 0.0002)?.engraving?.[1]?.travel).toBeCloseTo(
    0.0042,
    12,
  )
  expect(rampAtJump(ramp, undefined)).toBe(ramp)
  expect(rampAtJump({ friction: 5e6 }, 0.001)).toEqual({ friction: 5e6 })
})

it('simulates a load with a jump and the same load jammed into the lands differently, with a ramp', () => {
  const ramp = { ...values, engravingPressure: 6e7, engravingLength: 0.005 }
  const run = (jump: number) =>
    interiorRequest({ values: ramp, powder: undefined, boreArea: 4.7e-5, jump }).body.load
  const [jumped, jammed] = [run(0.0015), run(-0.0003)]
  expect(jumped.resistance?.engraving?.[0]?.travel).toBe(0.0015)
  expect(jammed.resistance?.engraving?.[0]?.travel).toBe(0)
  const [a, b] = [interior(jumped), interior(jammed)]
  if (!a.valid || !b.valid) throw new Error('both runs should be valid')
  expect(b.peakBreechPressure).toBeGreaterThan(a.peakBreechPressure * 1.001)
  // without a ramp the jump changes nothing
  const plain = (jump: number) =>
    interiorRequest({ values, powder: undefined, boreArea: 4.7e-5, jump }).body.load
  expect(plain(0.0015)).toEqual(plain(-0.0003))
})

it('gives a powder without its own coefficient the default of its grain form, and says so', () => {
  const { temperatureSensitivity: _, ...without } = demo
  const ball = interiorRequest({ values, powder: { ...without, grainForm: 'ball' } })
  expect(ball.body.load.propellant.temperatureSensitivity).toMatchObject({
    hot: 0.0027,
    cold: 0.0012,
  })
  expect(ball.sensitivityDefault?.form).toBe('ball')
  // the reference is the fitted propellant temperature of the record, else 21 °C
  const reference = without.interior
    ? without.interior.propellantTemperature.value + 273.15
    : 294.15
  expect(ball.body.load.propellant.temperatureSensitivity?.reference).toBeCloseTo(reference, 9)
  const other = interiorRequest({ values, powder: { ...without, grainForm: 'other' } })
  expect(other.body.load.propellant.temperatureSensitivity).toBeUndefined()
  expect(other.sensitivityDefault).toBeUndefined()
  expect(interiorRequest({ values, powder: undefined }).sensitivityDefault).toBeUndefined()
})

it('takes the default of the grain form a link carried when the powder record is missing', () => {
  const linked = { grainForm: 'ball' as const, sensitivityReference: 290 }
  const r = interiorRequest({ values, powder: undefined, linked })
  expect(r.body.load.propellant.temperatureSensitivity).toEqual({
    reference: 290,
    cold: 0.0012,
    hot: 0.0027,
  })
  expect(r.sensitivityDefault?.form).toBe('ball')
})
