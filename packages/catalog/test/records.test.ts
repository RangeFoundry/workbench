import type { Powder } from '@rangefoundry/schema'
import { describe, expect, it } from 'vitest'
import { type Bundle, checkRecords } from '../src/records.ts'
import { bundle } from './bundle.ts'

/** The test bundle with case diameter P1 and case length L3 on alpha-rifle: its capacity must stay under 5.7 g. */
const sized: Bundle = {
  ...bundle,
  cartridges: bundle.cartridges.map((c) =>
    c.id === 'alpha-rifle'
      ? {
          ...c,
          values: [
            ...c.values,
            { side: 'cartridge', symbol: 'P1', quantity: 'length', value: 11.9 },
            { side: 'cartridge', symbol: 'L3', quantity: 'length', value: 51 },
          ],
        }
      : c,
  ),
}

/** The capacity errors of the sized bundle with the water capacity of its one capacity set to `grams`. */
const capacityErrors = (grams: number) =>
  checkRecords({
    bundle: {
      ...sized,
      capacities: sized.capacities.map((c) => ({ ...c, waterCapacity: { value: grams } })),
    },
    published: [],
    loadTables: {},
    singleRoot: true,
  }).errors.filter((e) => e.startsWith('capacities/'))

/** The default capacity errors of alpha-rifle with `capacity` as its default and the bundle's `capacities`. */
const defaultErrors = (capacity: string, capacities = bundle.capacities) =>
  checkRecords({
    bundle: {
      ...bundle,
      cartridges: bundle.cartridges.map((c) => (c.id === 'alpha-rifle' ? { ...c, defaults: { capacity } } : c)),
      capacities,
    },
    published: [],
    loadTables: {},
    singleRoot: true,
  }).errors.filter((e) => e.includes('default capacity'))

/** The base errors of the bundle with example-b-slow of `base` and `composition`, in the core records or a data set. */
const baseErrors = (base: Powder['propellantBase'], composition: Powder['composition'], dataSet = false) =>
  checkRecords({
    bundle: {
      ...bundle,
      powders: bundle.powders.map((p) =>
        p.id === 'example-b-slow' ? { ...p, ...(base && { propellantBase: base }), composition } : p,
      ),
    },
    published: [],
    loadTables: {},
    singleRoot: true,
    dataSet,
  }).errors.filter((e) => e.includes('propellantBase'))

const nitroglycerin = [
  { name: 'Nitrocellulose', cas: '9004-70-0', min: 60, max: 85 },
  { name: 'Nitroglycerin', cas: '55-63-0', min: 15, max: 40 },
]
const nitrocellulose = [{ name: 'Nitrocellulose', cas: '9004-70-0', min: 90, max: 100 }]

describe('checkRecords base rule', () => {
  it('reports a base the composition does not give, outside a data set', () => {
    expect(baseErrors('double', nitroglycerin)).toEqual([])
    expect(baseErrors('single', nitroglycerin)).toEqual([
      'powders/example-b-slow.json: propellantBase is single, its composition makes it double base',
    ])
    expect(baseErrors(undefined, nitroglycerin)).toEqual([
      'powders/example-b-slow.json: propellantBase is unset, its composition makes it double base',
    ])
    expect(baseErrors('double', nitrocellulose)).toEqual([
      'powders/example-b-slow.json: propellantBase is double, its composition makes it single base',
    ])
    expect(baseErrors('single', nitroglycerin, true)).toEqual([])
  })
})

const [alphaCapacity] = bundle.capacities
if (!alphaCapacity) throw new Error('bundle capacity missing')

describe('checkRecords capacities', () => {
  it('checks a capacity against the cartridge its catalogue reference names', () => {
    expect(capacityErrors(3.6)).toEqual([])
    // 67.7 is a capacity in grains entered as grams
    expect(capacityErrors(67.7)).toEqual([
      'capacities/alpha-rifle-test.json: capacity-range: water capacity 67.7 g is outside 0 to 5.7 g (cylinder enclosing the case)',
    ])
  })
})

describe('checkRecords default capacity', () => {
  it('reports a default that is no record or a record of another cartridge', () => {
    expect(defaultErrors('catalogue:missing')).toEqual([
      'cartridges/alpha-rifle.json: unknown default capacity "catalogue:missing"',
    ])
    expect(
      defaultErrors('catalogue:alpha-rifle-test', [{ ...alphaCapacity, cartridge: 'catalogue:beta-pistol' }]),
    ).toContain(
      'cartridges/alpha-rifle.json: default capacity "catalogue:alpha-rifle-test" is a capacity of another cartridge',
    )
  })

  it('reports an estimate as the default', () => {
    expect(
      defaultErrors('catalogue:alpha-rifle-test', [
        {
          ...alphaCapacity,
          provenance: { kind: 'derived', sources: [{ title: 'Outline estimate' }] },
        },
      ]),
    ).toEqual([
      'cartridges/alpha-rifle.json: default capacity "catalogue:alpha-rifle-test" is neither published nor measured',
    ])
  })
})
