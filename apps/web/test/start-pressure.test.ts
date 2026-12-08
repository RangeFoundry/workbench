import { bulletStructures } from '@rangefoundry/ballistics'
import { constructionFields } from '@rangefoundry/schema'
import { expect, it } from 'vitest'
import { followWrites, openedStartMove } from '../src/components/use-workbench-load.ts'
import { english } from '../src/i18n/translate.ts'
import type { Suggestions } from '../src/lib/input-defaults.ts'
import {
  earlierStartPressure,
  formerStartPressure,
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

/** At a barrel that is only assumed (the class's own, or one of Settings), of a cartridge of `cartridgeClass`. */
const assumed = (
  barrel: number,
  structure: string | undefined,
  cartridgeClass: 'rifle' | 'pistol' | undefined,
  barrelAssumed = true,
) =>
  startPressureDefault({
    barrel,
    barrelAssumed,
    cartridgeClass,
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
  expect(assumed(rifle, 'cup-and-core', 'rifle').si).toBe(29.2e6)
  expect(assumed(rifle, undefined, 'rifle').si).toBe(29.2e6)
})

it('lets a Settings barrel follow the cartridge class, not its length', () => {
  // 250 mm of Settings on a rifle cartridge: the rifle values, not handgun 30.8 or 50 MPa
  expect([assumed(0.25, undefined, 'rifle').si, assumed(0.25, 'monolithic', 'rifle').si]).toEqual([
    29.2e6, 35.3e6,
  ])
  // 610 mm of Settings on a pistol cartridge: handgun cast, not rifle 30 MPa
  expect(assumed(0.61, 'cast', 'pistol').si).toBe(24.3e6)
  // a firearm's 250 mm barrel still decides by its length
  expect(assumed(0.25, undefined, 'rifle', false).si).toBe(30.8e6)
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

it('takes the higher of the handgun and the rifle value without a barrel or a cartridge class', () => {
  expect(of(undefined).si).toBe(30.8e6)
  // cast: handgun 24.3 MPa, rifle 30 MPa
  expect(assumed(0.25, 'cast', undefined).si).toBe(30e6)
  expect(assumed(rifle, 'cup-and-core', undefined).si).toBe(30.8e6)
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

it('gives the start pressure of the rule before, which a load saved without a value ran at', () => {
  const former = (
    barrel: number | undefined,
    barrelAssumed: boolean,
    structure?: string,
    fittedPowder = true,
    current = cited,
  ) =>
    formerStartPressure({
      barrel,
      barrelAssumed,
      construction: structure === undefined ? undefined : { structure },
      current,
      fittedPowder,
    })
  expect([
    former(rifle, false),
    former(rifle, false, 'cup-and-core', false),
    former(rifle, true),
    former(undefined, false, 'cup-and-core'),
    former(pistol, false, 'cup-and-core'),
    former(rifle, false, undefined, true, 28e6),
  ]).toEqual([30e6, 29.2e6, 50e6, 30.8e6, 30.8e6, 28e6])
})

it('lets an opened load follow the current rule where it saved a default, and names the value it moved from', () => {
  const move = (
    opened: { held: boolean; marked: boolean | undefined },
    si: number | undefined,
    current: number,
    o: { barrel: number; assumed?: true; structure?: string; designed?: true; ownStart?: true },
  ) =>
    openedStartMove({
      opened,
      si,
      current,
      barrel: o.barrel,
      barrelDefault: o.assumed ? { si: o.barrel, source: '', assumed: true } : undefined,
      construction: o.structure === undefined ? undefined : { structure: o.structure },
      settings: cited,
      fittedPowder: !o.designed,
      recordStart: o.ownStart === true,
    })
  // a typed powder: the earlier rule held no value for a fitted one in a rifle barrel
  const settingsBarrel = {
    barrel: 0.61,
    assumed: true,
    structure: 'cup-and-core',
    designed: true,
  } as const
  expect([
    // saved as a default
    move({ held: true, marked: true }, 50e6, 29.2e6, { barrel: rifle }),
    // saved before the mark, equal to the earlier rule's value
    move({ held: true, marked: undefined }, 29.2e6, 30.8e6, settingsBarrel),
    // typed: the empty list
    move({ held: true, marked: false }, 29.2e6, 30.8e6, settingsBarrel),
    // not saved, a fitted powder in a known rifle barrel
    move({ held: false, marked: undefined }, undefined, 29.2e6, { barrel: rifle }),
    // not saved, no firearm, a construction not stated
    move({ held: false, marked: undefined }, undefined, 29.2e6, { barrel: rifle, assumed: true }),
    // not saved, the powder's own start pressure
    move({ held: false, marked: undefined }, undefined, 29.2e6, {
      barrel: rifle,
      assumed: true,
      designed: true,
      ownStart: true,
    }),
  ]).toEqual([
    { follow: true, was: 50e6 },
    { follow: true, was: 29.2e6 },
    { follow: false, was: undefined },
    { follow: false, was: 30e6 },
    { follow: false, was: 50e6 },
    { follow: false, was: undefined },
  ])
})
