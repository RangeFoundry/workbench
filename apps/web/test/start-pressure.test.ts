import { bulletStructures } from '@rangefoundry/ballistics'
import { constructionFields } from '@rangefoundry/schema'
import { expect, it } from 'vitest'
import { followWrites } from '../src/components/use-workbench-load.ts'
import { english } from '../src/i18n/translate.ts'
import type { Suggestions } from '../src/lib/input-defaults.ts'
import {
  earlierStartPressure,
  fittedRifleStart,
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

/** At a barrel that is only assumed: the rifle class's own, or one of Settings. */
const assumed = (barrel: number, structure: string | undefined, rifleClassBarrel: boolean) =>
  startPressureDefault({
    barrel,
    barrelAssumed: true,
    rifleClassBarrel,
    construction: structure === undefined ? undefined : { structure },
    current: cited,
    show,
    t: english.t,
  })

it('gives two bullets of different construction different default start pressures', () => {
  const lead = of(pistol, 'cast')
  const solid = of(pistol, 'monolithic')
  expect([lead.si, solid.si]).toEqual([24.3e6, 50e6])
  expect(lead.approximate).toBe(true)
})

it('gives a rifle barrel the rifle value of the construction', () => {
  expect(of(rifle, 'cup-and-core').si).toBe(29.2e6)
  // plated has no rifle rows: the rifle assumption
  expect(of(rifle, 'plated').si).toBe(cited)
})

it('gives a rifle cartridge at its assumed barrel the rifle value', () => {
  expect(assumed(rifle, 'cup-and-core', true).si).toBe(29.2e6)
  expect(assumed(rifle, undefined, true).si).toBe(29.2e6)
})

it('lets a known barrel under 300 mm pick the handgun value, also for a rifle cartridge', () => {
  expect([of(0.25, 'cup-and-core').si, of(0.25, 'monolithic').si]).toEqual([30.8e6, 50e6])
})

it('counts a bullet whose construction is not stated as jacketed', () => {
  expect([of(rifle).si, of(rifle, 'frangible').si, of(pistol).si]).toEqual([29.2e6, 29.2e6, 30.8e6])
  expect(
    startPressureDefault({ barrel: rifle, construction: {}, current: cited, show, t: english.t })
      .si,
  ).toBe(29.2e6)
})

it('takes monolithic only from a stated structure', () => {
  expect([of(rifle, 'monolithic').si, of(pistol, 'monolithic').si]).toEqual([35.3e6, 50e6])
})

it('takes the higher of the handgun and the rifle value without a barrel or at a Settings barrel', () => {
  expect(of(undefined).si).toBe(30.8e6)
  // cast: handgun 24.3 MPa, rifle 30 MPa
  expect(assumed(0.25, 'cast', false).si).toBe(30e6)
  expect(assumed(rifle, 'cup-and-core', false).si).toBe(30.8e6)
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

it('gives the 30 MPa a fitted powder kept in a known rifle barrel under the rule before, and nothing elsewhere', () => {
  const former = (barrel: number, barrelAssumed: boolean, fittedPowder = true, current = cited) =>
    fittedRifleStart({ barrel, barrelAssumed, current, fittedPowder })
  expect(former(rifle, false)).toBe(30e6)
  expect([
    former(rifle, true),
    former(pistol, false),
    former(rifle, false, false),
    former(rifle, false, true, 28e6),
  ]).toEqual([undefined, undefined, undefined, undefined])
})
