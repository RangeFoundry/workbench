import { bulletStructures } from '@rangefoundry/ballistics'
import { constructionFields } from '@rangefoundry/schema'
import { expect, it } from 'vitest'
import { followWrites } from '../src/components/use-workbench-load.ts'
import { english } from '../src/i18n/translate.ts'
import type { Suggestions } from '../src/lib/input-defaults.ts'
import {
  earlierStartPressure,
  keptStartPressure,
  startPressureDefault,
} from '../src/lib/start-pressure.ts'
import { presetUnits } from '../src/lib/units.ts'
import { citedDefaults } from '../src/lib/workbench-defaults.ts'

const cited = citedDefaults.startPressure.si
const show = { text: (si: number) => (si / 1e6).toFixed(1), unit: 'MPa' }
const pistol = 0.1016
const rifle = 0.6096

const of = (barrel: number | undefined, structure?: string, current = cited) =>
  startPressureDefault({
    barrel,
    construction: structure === undefined ? undefined : { structure },
    current,
    show,
    t: english.t,
  })

/** A powder fitted without a start pressure of its own, at a barrel that is only assumed. */
const assumedFitted = (barrel: number, structure?: string) =>
  startPressureDefault({
    barrel,
    barrelAssumed: true,
    construction: structure === undefined ? undefined : { structure },
    current: cited,
    fittedPowder: true,
    show,
    t: english.t,
  })

it('gives two bullets of different construction different default start pressures', () => {
  const lead = startPressureDefault({
    barrel: pistol,
    construction: { structure: 'cast' },
    current: cited,
    show,
    t: english.t,
  })
  const solid = of(pistol, 'monolithic')
  expect([lead.si, solid.si]).toEqual([24.3e6, 50e6])
  expect(lead.approximate).toBe(true)
})

it('gives a rifle barrel the rifle value of the construction', () => {
  expect(of(rifle, 'monolithic').si).toBe(35.3e6)
  expect(of(rifle, 'cup-and-core').si).toBe(29.2e6)
  // plated has no rifle rows: the rifle assumption
  expect(of(rifle, 'plated').si).toBe(cited)
})

it('counts a bullet whose construction is not known as monolithic, the highest start pressure', () => {
  expect([of(pistol).si, of(pistol, 'frangible').si, of(rifle).si]).toEqual([50e6, 50e6, 35.3e6])
})

it('takes the higher of the handgun and the rifle value without a barrel length', () => {
  expect(of(undefined).si).toBe(50e6)
  expect(of(undefined, 'cup-and-core').si).toBe(30.8e6)
})

it('takes the higher of the handgun and the rifle value at an assumed barrel', () => {
  // cast: handgun 24.3 MPa, the fit 30 MPa
  const cast = assumedFitted(pistol, 'cast')
  expect([cast.si, cast.approximate]).toEqual([30e6, undefined])
  // no construction: handgun monolithic 50 MPa over the fit
  expect(assumedFitted(rifle).si).toBe(50e6)
  // cup-and-core: handgun jacketed 30.8 MPa over the fit
  const jacketed = assumedFitted(rifle, 'cup-and-core')
  expect([jacketed.si, jacketed.approximate]).toEqual([30.8e6, true])
})

it('keeps the start pressure of the fit for a rifle and a powder fitted without one', () => {
  const fitted = (barrel: number, current = cited) =>
    startPressureDefault({
      barrel,
      construction: { structure: 'monolithic' },
      current,
      fittedPowder: true,
      show,
      t: english.t,
    })
  expect([fitted(rifle).si, fitted(rifle).approximate]).toEqual([30e6, undefined])
  // the handgun rows of the fit ran at the value of their construction
  expect(fitted(pistol).si).toBe(50e6)
  expect(fitted(rifle, 28e6).si).toBe(28e6)
})

it("keeps the user's own default of Settings", () => {
  expect(of(pistol, 'cast', 28e6).si).toBe(28e6)
})

/** What the follow effect writes for a start pressure that follows the default of a bullet. */
const written = (followed: boolean, now: number, suggestion: number) => {
  const suggestions: Suggestions = { startPressure: { si: suggestion, source: '' } }
  return followWrites({
    followed: new Set(followed ? ['startPressure' as const] : []),
    seatedVolume: false,
    now: { startPressure: { text: '', si: now } },
    suggestions,
    written: {},
    system: presetUnits('metric-grams'),
  }).map(([k, v]) => [k, v.si])
}

it('writes the default of a new bullet over the one before, and never over a typed value', () => {
  expect(written(true, cited, 24.3e6)).toEqual([['startPressure', 24.3e6]])
  expect(written(false, 31e6, 24.3e6)).toEqual([])
})

it('maps every structure of the bullet schema in the one table of core', () => {
  const structures = constructionFields.shape.structure.unwrap().options
  expect(structures.filter((s) => !Object.hasOwn(bulletStructures, s))).toEqual([])
  expect(Object.keys(bulletStructures).sort()).toEqual([...structures].sort())
})

const earlier = (barrel: number | undefined, structure?: string, fittedPowder = false) =>
  earlierStartPressure({
    barrel,
    construction: structure === undefined ? undefined : { structure },
    current: cited,
    fittedPowder,
  })

it('gives the by-construction value a load saved before the current rule holds', () => {
  // a handgun bullet without a construction counted as jacketed; a stated one kept its value
  expect([earlier(pistol), earlier(pistol, 'cast'), earlier(rifle, 'monolithic')]).toEqual([
    30.8e6, 24.3e6, 35.3e6,
  ])
})

it('gives no earlier value where the earlier rule saved none: the rifle assumption, a fitted powder at a rifle barrel, a tuned default', () => {
  expect(earlier(rifle)).toBeUndefined()
  expect(earlier(rifle, 'cup-and-core', true)).toBeUndefined()
  expect(
    earlierStartPressure({ barrel: pistol, construction: undefined, current: 20e6 }),
  ).toBeUndefined()
})

it('tells a kept start pressure equal to the current or the earlier default from any other', () => {
  expect(keptStartPressure(50e6, 50e6, 30.8e6)).toBe('current')
  expect(keptStartPressure(30.8e6, 50e6, 30.8e6)).toBe('earlier')
  expect(keptStartPressure(31e6, 50e6, 30.8e6)).toBeUndefined()
  expect(keptStartPressure(30.8e6, 50e6, undefined)).toBeUndefined()
})
