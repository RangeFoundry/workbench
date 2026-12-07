import { lbPerSqInToKgPerSqM, workbenchValueKeys } from '@rangefoundry/ballistics'
import {
  checkUserRefs,
  ladderStepKinds,
  load as loadSchema,
  parseRef,
  userId,
  userRecord,
} from '@rangefoundry/schema'
import { describe, expect, it } from 'vitest'
import { bulletFields, interiorFields, specFields } from '../src/lib/interior-input.ts'
import {
  capacityOfRecord,
  capacityRecord,
  fromLoad,
  type Givers,
  givenKeys,
  type LoadParts,
  measuredCapacityId,
  measuredCapacityRef,
  overrideKeys,
  savedCapacityRef,
  toApiLoad,
  toLoad,
  withLadderRecord,
} from '../src/lib/load-record.ts'
import { waterVolume } from '../src/lib/units.ts'
import { canonicalJson } from '../src/lib/user-data.ts'

const none: Givers = {
  defaults: {},
  defaulted: new Set(),
  followed: new Set(),
  suggestions: {},
  previewed: {},
  seatingKept: false,
  gunMass: false,
}

const values = {
  volume: 3.6e-6,
  boreDiameter: 0.00762,
  boreArea: 4.751e-5,
  travel: 0.5334,
  twist: 0.254,
  bulletMass: 0.010886,
  charge: 0.0024,
  propellantEnergy: 3950000,
  gamma: 1.215,
  density: 1600,
  covolume: 0.00097,
  vivacity: 0.612,
  exponent: 1,
  referencePressure: 98066.5,
  propellantTemperature: 294.15,
  ignitionPressure: 5e6,
  startPressure: 2.5e7,
  sebert: 0.9,
  formA: 0.05,
  formM: 0.5,
  formQ: 0.5,
  formZ1: 0.8,
  leakArea: 1e-9,
  boreFriction: 3e6,
  engravingPressure: 1.2e7,
  engravingLength: 0.0007,
  firearmMass: 3.7,
}

const parts = (over: Partial<LoadParts> = {}): LoadParts => ({
  values,
  given: new Set(),
  cartridge: 'catalogue:308-win',
  bullet: 'catalogue:fixture-bullet-168',
  powder: 'catalogue:fixture-powder-fp40',
  notes: '',
  sessions: [],
  ...over,
})

describe('the keys of a load', () => {
  it('are the workbench fields but the charge, the keys the solver reads', () => {
    expect([...overrideKeys, 'charge'].sort()).toEqual([...workbenchValueKeys].sort())
    const bulletKeys: string[] = bulletFields.map((f) => f.key)
    const specKeys: string[] = specFields.map((f) => f.key)
    expect(interiorFields.map((f) => f.key).filter((k) => k !== 'charge')).toEqual(
      expect.arrayContaining(
        overrideKeys.filter(
          (k) => k !== 'firearmMass' && !bulletKeys.includes(k) && !specKeys.includes(k),
        ),
      ),
    )
    // the keys no interior field has: the typed bullet values, in their own fields
    expect(overrideKeys).toEqual(expect.arrayContaining([...bulletKeys, ...specKeys]))
  })
})

describe('toLoad', () => {
  it('saves the typed values under analysis.overrides in stored units and the charge as its own', () => {
    const l = toLoad(parts())
    expect(l.charge).toEqual({ value: 2.4 })
    expect(l.analysis?.overrides?.bulletMass).toBe(10.886)
    expect(l.analysis?.overrides?.propellantTemperature).toBe(21)
    expect(l.analysis?.overrides?.startPressure).toBe(250)
    expect(l.analysis?.overrides?.volume).toBe(3.6)
    expect(l.analysis?.overrides).not.toHaveProperty('charge')
    expect(loadSchema.safeParse(l).success).toBe(true)
  })

  it('leaves out every value a record, the Settings, the seating or the gun gives', () => {
    const given = new Set(['bulletMass', 'volume', 'twist', 'firearmMass', 'gamma'])
    const l = toLoad(parts({ given }))
    for (const k of given) expect(l.analysis?.overrides).not.toHaveProperty(k)
    expect(l.analysis?.overrides?.boreDiameter).toBe(7.62)
  })

  it('keeps a user powder design as its reference and leaves out the values it gives', () => {
    const powder = 'user:5d4c3b2a-1f0e-4d9c-8b7a-6a5f4e3d2c1b'
    const given = new Set(['gamma', 'vivacity'])
    const l = toLoad(parts({ powder, given }))
    expect(l.powder).toBe(powder)
    expect(l.analysis?.overrides).not.toHaveProperty('vivacity')
    expect(loadSchema.safeParse(l).success).toBe(true)
  })

  it('saves a typed base form under analysis and opens it as a link key', () => {
    const l = toLoad(
      parts({
        values: { bulletBaseLength: 0.005 },
        bulletBase: 'boat-tail',
      }),
    )
    expect(l.analysis).toEqual({
      overrides: { bulletBaseLength: 5 },
      bulletBase: 'boat-tail',
    })
    expect(loadSchema.safeParse(l).success).toBe(true)
    const { query } = fromLoad(l)
    expect(query.get('bulletBase')).toBe('boat-tail')
    expect(Number(query.get('bulletBaseLength'))).toBeCloseTo(0.005, 12)
  })

  it('writes no analysis for a load of references only', () => {
    const l = toLoad(parts({ values: { charge: 0.0024 } }))
    expect(l.analysis).toBeUndefined()
    expect(l.charge).toEqual({ value: 2.4 })
  })

  it('leaves a charge of 0 out, as the schema would reject it', () => {
    const l = toLoad(parts({ values: { charge: 0 } }))
    expect(l.charge).toBeUndefined()
    expect(loadSchema.safeParse(l).success).toBe(true)
  })

  it('writes an empty text and no sessions as absent', () => {
    const l = toLoad(parts({ values: {}, notes: '' }))
    expect(l.note).toBeUndefined()
    expect(l.sessions).toBeUndefined()
    expect(l.case).toBeUndefined()
    expect(l.seating).toBeUndefined()
  })

  it('stores the ladder step in the unit of its kind and leaves the charge kind out', () => {
    const charge = toLoad(
      parts({ ladder: { kind: 'charge', stepCount: 5, step: 1.3e-5, direction: 'down' } }),
    )
    expect(charge.analysis?.ladder).toEqual({ stepCount: 5, step: 0.013, direction: 'down' })
    const seating = toLoad(
      parts({ ladder: { kind: 'seating', stepCount: 3, step: 0.0005, direction: 'around' } }),
    )
    expect(seating.analysis?.ladder).toEqual({
      kind: 'seating',
      stepCount: 3,
      step: 0.5,
      direction: 'around',
    })
    const temperature = toLoad(
      parts({ ladder: { kind: 'temperature', stepCount: 4, step: 10, direction: 'up' } }),
    )
    expect(temperature.analysis?.ladder?.step).toBe(10)
    expect(ladderStepKinds.temperature).toBe('absoluteTemperature')
  })

  it('leaves a step of 0 out, as the schema would reject it', () => {
    const l = toLoad(parts({ ladder: { kind: 'charge', stepCount: 3, step: 0, direction: 'up' } }))
    expect(l.analysis?.ladder?.step).toBeUndefined()
    expect(loadSchema.safeParse(l).success).toBe(true)
  })
})

describe('givenKeys', () => {
  const v = { bulletMass: 0.010886, gamma: 1.215, volume: 3.6e-6, travel: 0.5, twist: 0.254 }

  it('knows the values of the powder record, within rounding', () => {
    const g = givenKeys(v, { ...none, origin: { gamma: 1.215 * (1 + 1e-12), vivacity: 1 } })
    expect([...g]).toEqual(['gamma'])
  })

  it('knows the values of the bullet record or design', () => {
    expect([...givenKeys(v, { ...none, bullet: { bulletMass: 0.010886 } })]).toEqual(['bulletMass'])
    expect([...givenKeys(v, { ...none, bullet: { bulletMass: 0.0108 } })]).toEqual([])
    const typed = { ...v, bulletDiameter: 0.00782, bulletLength: 0.0312, bulletBcG7: 150 }
    const record = { bulletMass: 0.010886, bulletDiameter: 0.00782, bulletLength: 0.03 }
    expect([...givenKeys(typed, { ...none, bullet: record })].sort()).toEqual([
      'bulletDiameter',
      'bulletMass',
    ])
  })

  it('knows a Settings default while the field holds it', () => {
    const g = givenKeys(v, {
      ...none,
      defaults: { gamma: 1.215, twist: 0.3 },
      defaulted: new Set(['gamma', 'twist']),
    })
    expect([...g]).toEqual(['gamma'])
    expect([...givenKeys(v, { ...none, defaults: { gamma: 1.215 } })]).toEqual([])
  })

  it('knows a followed default while the field holds it', () => {
    const g = givenKeys(v, {
      ...none,
      followed: new Set(['volume', 'twist']),
      suggestions: { volume: 3.6e-6, twist: 0.3 },
    })
    expect([...g]).toEqual(['volume'])
  })

  it('knows the volume and travel of a seating the load keeps', () => {
    const previewed = { volume: 3.6e-6, travel: 0.4 }
    expect([...givenKeys(v, { ...none, previewed, seatingKept: true })]).toEqual(['volume'])
    expect([...givenKeys(v, { ...none, previewed })]).toEqual([])
  })

  it('knows the gun weight of a firearm the load names, and a typed one', () => {
    expect([...givenKeys({ firearmMass: 3.7 }, { ...none, gunMass: true })]).toEqual([
      'firearmMass',
    ])
    expect([...givenKeys({ firearmMass: 3.7 }, none)]).toEqual([])
  })

  it('has no key for an empty field', () => {
    expect([...givenKeys({ gamma: undefined }, { ...none, origin: { gamma: 1.2 } })]).toEqual([])
  })
})

describe('opening and saving a load', () => {
  const full = parts({
    firearm: 'user:6f0f4d3e-0a43-4a43-9a3d-3a2f2e1f0c21',
    notes: 'first ladder',
    capacity: measuredCapacityRef('catalogue:308-win', 3.6e-6),
    seating: { by: 'overallLength', value: 0.07112 },
    ladder: { kind: 'seating', stepCount: 5, step: 0.0003, direction: 'around' },
    sessions: ['user:3f1c2b4e-9a7d-4c1e-8b25-6d0f4a9e7c13', 'catalogue:example-session'],
  })

  /** What the workbench holds after it opened `l`: the values of the query and the session references. */
  const reopened = (l: ReturnType<typeof toLoad>): LoadParts => {
    const { query, sessions } = fromLoad(l)
    const si = (k: string) => (query.has(k) ? Number(query.get(k)) : undefined)
    const kind = (query.get('ladderKind') ?? 'charge') as 'charge' | 'seating' | 'temperature'
    return {
      values: Object.fromEntries([...overrideKeys, 'charge'].map((k) => [k, si(k)])),
      given: new Set(),
      cartridge: l.cartridge,
      firearm: l.firearm,
      bullet: typeof l.bullet === 'string' ? l.bullet : undefined,
      powder: typeof l.powder === 'string' ? l.powder : undefined,
      notes: l.note ?? '',
      capacity: l.capacity,
      seating: l.seating && {
        by: l.seating.by,
        value: Number(query.get(l.seating.by)),
      },
      ladder:
        (query.has('ladderSteps') && {
          kind,
          stepCount: Number(query.get('ladderSteps')),
          step: si('ladderStep'),
          direction: query.get('ladderDirection') as 'up',
        }) ||
        undefined,
      sessions,
    }
  }

  it('gives the same load after opening and saving it again', () => {
    const saved = toLoad(full)
    expect(loadSchema.safeParse(saved).success).toBe(true)
    const again = toLoad(reopened(saved))
    expect(canonicalJson(again)).toBe(canonicalJson(saved))
    // and once more: the rounding of stored values settles at the first save
    expect(canonicalJson(toLoad(reopened(again)))).toBe(canonicalJson(again))
  })

  it('opens the typed values and the charge as a link would carry them, in SI', () => {
    const { query, typed } = fromLoad(toLoad(full))
    expect(Number(query.get('bulletMass'))).toBeCloseTo(0.010886, 12)
    expect(Number(query.get('propellantTemperature'))).toBeCloseTo(294.15, 9)
    expect(Number(query.get('charge'))).toBeCloseTo(0.0024, 12)
    expect(Number(query.get('overallLength'))).toBeCloseTo(0.07112, 12)
    expect(query.has('measuredWaterCapacity')).toBe(false)
    expect(query.get('ladderKind')).toBe('seating')
    expect(Number(query.get('ladderStep'))).toBeCloseTo(0.0003, 12)
    expect(typed.has('bulletMass')).toBe(true)
    expect(typed.has('charge')).toBe(false)
  })

  it('saves and opens the typed bullet values in stored units', () => {
    const typed = { ...values, bulletDiameter: 0.00782, bulletLength: 0.0312, bulletBcG7: 150 }
    const l = toLoad(parts({ values: typed, given: new Set() }))
    expect(l.analysis?.overrides).toMatchObject({ bulletDiameter: 7.82, bulletLength: 31.2 })
    expect(l.analysis?.overrides?.bulletBcG7).toBeCloseTo(150 / lbPerSqInToKgPerSqM, 9)
    expect(loadSchema.safeParse(l).success).toBe(true)
    const { query, typed: keys } = fromLoad(l)
    expect(Number(query.get('bulletDiameter'))).toBeCloseTo(0.00782, 12)
    expect(Number(query.get('bulletLength'))).toBeCloseTo(0.0312, 12)
    expect(keys.has('bulletBcG7')).toBe(true)
    // a value the record gives is no override
    const given = toLoad(parts({ values: typed, given: new Set(['bulletDiameter']) }))
    expect(given.analysis?.overrides).not.toHaveProperty('bulletDiameter')
  })

  it('marks a start pressure from a default on save and opens it marked', () => {
    const fromDefault = new Set(['startPressure', 'volume'])
    const l = toLoad(parts({ given: new Set(['volume']), fromDefault }))
    expect(l.analysis?.overrides?.startPressure).toBe(250)
    expect(loadSchema.parse(l).analysis?.fromDefault).toEqual(['startPressure'])
    expect(fromLoad(l).fromDefault).toEqual(new Set(['startPressure']))
    expect(toApiLoad(parts({ fromDefault }), {}).analysis).not.toHaveProperty('fromDefault')
    expect(fromLoad(toLoad(parts())).fromDefault).toBeUndefined()
  })

  it('saves a typed start pressure with an empty mark list, which tells it from a load saved before the mark', () => {
    const l = toLoad(parts({ fromDefault: new Set() }))
    expect(l.analysis?.overrides?.startPressure).toBe(250)
    expect(l.analysis?.fromDefault).toEqual([])
    expect(fromLoad(l).fromDefault).toEqual(new Set())
  })

  it('opens a load that marks a key this version does not know', () => {
    const l = toLoad(parts({ fromDefault: new Set(['startPressure']) }))
    const later = loadSchema.parse({
      ...l,
      analysis: { ...l.analysis, fromDefault: ['startPressure', 'laterKey'] },
    })
    expect(fromLoad(later).fromDefault).toEqual(new Set(['startPressure']))
  })

  it('opens a load of references only with nothing typed', () => {
    const { query, typed } = fromLoad({ origin: 'user', cartridge: 'catalogue:308-win' })
    expect([...query.keys()]).toEqual([])
    expect(typed.size).toBe(0)
  })
})

describe('the measured case capacity of a load', () => {
  const cartridge = 'catalogue:308-win'
  const m3 = waterVolume(3.6)

  it('is read from a stored record of the load cartridge only', () => {
    const r = capacityRecord(cartridge, m3, new Date('2026-10-25T10:00:00Z'))
    expect(capacityOfRecord(r, cartridge)).toBe(3.6)
    expect(capacityOfRecord(r, 'catalogue:223-rem')).toBeUndefined()
    expect(capacityOfRecord({ kind: 'powder' }, cartridge)).toBeUndefined()
    expect(capacityOfRecord(undefined, cartridge)).toBeUndefined()
  })

  it('is saved as the measured record, else the request not answered, else the choice', () => {
    const user = measuredCapacityRef(cartridge, m3)
    const catalogue = 'catalogue:308-win-1'
    expect(savedCapacityRef(user, user, catalogue)).toBe(user)
    expect(savedCapacityRef(undefined, 'user:missing', undefined)).toBe('user:missing')
    // a chosen capacity clears the request, so the choice is what is left to save
    expect(savedCapacityRef(undefined, undefined, catalogue)).toBe(catalogue)
    expect(savedCapacityRef(undefined, undefined, undefined)).toBeUndefined()
  })

  it('is a user capacity record named by the load', () => {
    const l = toLoad(
      parts({ capacity: measuredCapacityRef(cartridge, m3), cartridge: 'catalogue:308-win' }),
    )
    expect(loadSchema.safeParse(l).success).toBe(true)
    expect(l.capacity).toBe(`user:${measuredCapacityId(cartridge, m3)}`)
    expect(l.case).toBeUndefined()
  })

  it('names a case record next to the lot, and leaves the record out of the API file', () => {
    const base = parts({
      cartridge: 'catalogue:308-win',
      caseRecord: 'catalogue:example-case-308',
      lots: { powder: '', primer: '', case: 'L7', bullet: '' },
    })
    const l = toLoad(base)
    expect(loadSchema.safeParse(l).success).toBe(true)
    expect(l.case).toEqual({ record: 'catalogue:example-case-308', lot: 'L7' })
    expect(toLoad(parts({ caseRecord: 'catalogue:example-case-308' })).case).toEqual({
      record: 'catalogue:example-case-308',
    })
    expect(toApiLoad(base, { cartridge: 'catalogue:308-win' }).case).toBeUndefined()
  })

  it('keeps the range records of the ladder steps in the file and leaves them out of the API file', () => {
    const records = [
      { kind: 'charge' as const, value: 2.9, pressureSigns: ['ejectorMark' as const] },
    ]
    const base = parts({ ladderRecords: records })
    expect(toLoad(base).ladderRecords).toEqual(records)
    expect(toApiLoad(base, {}).ladderRecords).toBeUndefined()
    expect(toLoad(parts({ ladderRecords: [] })).ladderRecords).toBeUndefined()
  })

  it('puts a range record in the place of the one of its step and drops one with nothing but its step', () => {
    const a = { kind: 'charge' as const, value: 2.8, note: 'a' }
    const b = { kind: 'charge' as const, value: 2.9, note: 'b' }
    expect(withLadderRecord([a, b], { kind: 'charge', value: 2.8000000001, note: 'c' })).toEqual([
      { kind: 'charge', value: 2.8000000001, note: 'c' },
      b,
    ])
    expect(withLadderRecord([a, b], { kind: 'seating', value: 2.8, note: 'd' })).toEqual([
      a,
      b,
      { kind: 'seating', value: 2.8, note: 'd' },
    ])
    expect(withLadderRecord([a, b], { kind: 'charge', value: 2.8, note: undefined })).toEqual([b])
  })

  it('names a primer record next to the lot, keeps both through a saved file and refuses the older text', () => {
    const base = parts({
      cartridge: 'catalogue:308-win',
      primerRecord: 'catalogue:example-primer-lr',
      lots: { powder: '', primer: 'R1', case: '', bullet: '' },
    })
    const l = toLoad(base)
    expect(l.primer).toEqual({ record: 'catalogue:example-primer-lr', lot: 'R1' })
    const reopened = loadSchema.parse(JSON.parse(JSON.stringify(l)))
    expect(reopened.primer).toEqual(l.primer)
    expect(
      toLoad(parts({ lots: { powder: '', primer: 'R1', case: '', bullet: '' } })).primer,
    ).toEqual({
      lot: 'R1',
    })
    expect(toLoad(parts({})).primer).toBeUndefined()
    expect(toApiLoad(base, { cartridge: 'catalogue:308-win' }).primer).toBeUndefined()
    expect(
      loadSchema.safeParse({ ...l, primer: { manufacturer: 'catalogue:m', model: 'LR' } }).success,
    ).toBe(false)
  })

  it('has an id of one measurement: same value, same record, another value another one', () => {
    const id = measuredCapacityId(cartridge, m3)
    expect(userId.safeParse(id).success).toBe(true)
    expect(measuredCapacityId(cartridge, m3)).toBe(id)
    // a value read back from the stored grams has the same id
    expect(measuredCapacityId(cartridge, waterVolume(3.6000000000004))).toBe(id)
    expect(measuredCapacityId(cartridge, waterVolume(3.7))).not.toBe(id)
    expect(measuredCapacityId('catalogue:223-rem', m3)).not.toBe(id)
  })

  it('stores the water in g, and gives the volume back when opened', () => {
    const r = capacityRecord(cartridge, m3, new Date('2026-10-25T10:00:00Z'))
    const parsed = userRecord.parse(r)
    expect(parsed.kind === 'caseCapacity' && parsed.data.waterCapacity.value).toBe(3.6)
    expect(
      parsed.kind === 'caseCapacity' && waterVolume(parsed.data.waterCapacity.value),
    ).toBeCloseTo(m3, 15)
    expect(parseRef(measuredCapacityRef(cartridge, m3))?.id).toBe(r.id)
  })

  it('is answered by its record: no reference is left dangling', () => {
    const l = userRecord.parse({
      kind: 'load',
      id: '00000000-0000-4000-8000-000000006c31',
      name: 'Load',
      saved: '2026-10-25T10:00:00.000Z',
      data: toLoad(parts({ capacity: measuredCapacityRef(cartridge, m3) })),
    })
    const r = userRecord.parse(capacityRecord(cartridge, m3, new Date()))
    expect(checkUserRefs([l]).map((d) => d.field)).toEqual(['capacity'])
    expect(checkUserRefs([l, r])).toEqual([])
  })
})
