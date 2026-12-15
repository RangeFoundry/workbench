import { describe, expect, it } from 'vitest'
import { caseCapacity, catalogueCaseCapacity, defaultCapacity, loadWaterCapacity, userRecord } from '../src/index.ts'
import { expectIssueAt } from './issue-at.ts'

const provenance = { kind: 'published', sources: [{ title: 'Example manual' }] }
const catalogue = {
  id: 'example-308-win',
  origin: 'catalogue',
  cartridge: 'catalogue:308-win',
  waterCapacity: { value: 3.6 },
  caseManufacturer: 'catalogue:example-a',
  caseCondition: 'fired',
  provenance,
}
const user = {
  origin: 'user',
  cartridge: 'user:3f1c2b4e-9a7d-4c1e-8b25-6d0f4a9e7c13',
  waterCapacity: { value: 3.52 },
}

const issues = (value: unknown) =>
  caseCapacity.safeParse(value).error?.issues.map(({ code, path, message }) => ({
    code,
    path,
    message,
  }))

describe('CaseCapacity', () => {
  it('is one schema for a catalogue record and a user record', () => {
    expect(caseCapacity.safeParse(catalogue).success).toBe(true)
    expect(caseCapacity.safeParse(user).success).toBe(true)
    expect(catalogueCaseCapacity.safeParse(catalogue).success).toBe(true)
    expect(catalogueCaseCapacity.safeParse(user).success).toBe(false)
  })

  it('takes an optional primer state and fill level', () => {
    expect(caseCapacity.parse(user).primerState).toBeUndefined()
    expect(caseCapacity.parse(user).fillLevel).toBeUndefined()
    for (const primerState of ['primed-spent', 'unprimed'])
      expect(caseCapacity.parse({ ...user, primerState }).primerState).toBe(primerState)
    expect(catalogueCaseCapacity.parse({ ...catalogue, fillLevel: 'mouth' }).fillLevel).toBe('mouth')
    expectIssueAt(caseCapacity, { ...user, primerState: 'primed' }, 'primerState')
    expectIssueAt(caseCapacity, { ...user, fillLevel: 'shoulder' }, 'fillLevel')
    expect(catalogueCaseCapacity.parse({ ...catalogue, primerState: 'unprimed' }).primerState).toBe('unprimed')
    expect(catalogueCaseCapacity.parse({ ...catalogue, fromDrawing: true }).fromDrawing).toBe(true)
    expectIssueAt(caseCapacity, { ...catalogue, fromDrawing: false }, 'fromDrawing')
  })

  it('needs an id in a catalogue record, which names catalogue records only', () => {
    const { id: _id, provenance: _p, ...bare } = catalogue
    expectIssueAt(caseCapacity, bare, 'id')
    expectIssueAt(caseCapacity, { ...catalogue, cartridge: user.cartridge }, 'cartridge')
    expectIssueAt(caseCapacity, { ...catalogue, caseManufacturer: `user:${crypto.randomUUID()}` }, 'caseManufacturer')
  })
})

describe('CaseCapacity rules of each origin', () => {
  it('names each catalogue rule in its issue and needs no case manufacturer', () => {
    const { caseManufacturer: _m, ...noMaker } = catalogue
    expect(caseCapacity.safeParse(noMaker).success).toBe(true)
    const { provenance: _source, ...unsourced } = catalogue
    expect(caseCapacity.safeParse(unsourced).success).toBe(true)
    const { id: _id, provenance: _p, ...bare } = catalogue
    expect(issues({ ...bare, cartridge: user.cartridge })).toEqual([
      { code: 'custom', path: ['id'], message: 'A catalogue capacity needs an id' },
      {
        code: 'custom',
        path: ['cartridge'],
        message: 'A catalogue capacity names catalogue records only',
      },
    ])
    expect(catalogueCaseCapacity.safeParse(user).error?.issues).toMatchObject([
      { path: ['origin'], message: 'A catalogue record has origin catalogue' },
    ])
  })

  it('takes each origin and case condition and a note that is not empty', () => {
    for (const origin of ['user', 'shared']) expect(caseCapacity.safeParse({ ...user, origin }).success).toBe(true)
    for (const caseCondition of ['new', 'fired', 'sized'])
      expect(caseCapacity.safeParse({ ...user, caseCondition }).success).toBe(true)
    expectIssueAt(caseCapacity, { ...user, caseCondition: 'annealed' }, 'caseCondition')
    expect(caseCapacity.parse({ ...user, note: 'weighed twice' }).note).toBe('weighed twice')
    expectIssueAt(caseCapacity, { ...user, note: '' }, 'note')
  })

  it('refuses a plain cartridge id, a record of the earlier format', () => {
    expectIssueAt(caseCapacity, { ...catalogue, cartridge: '308-win' }, 'cartridge')
    const { origin: _o, ...old } = catalogue
    expectIssueAt(caseCapacity, old, 'origin')
  })

  it('is a user record of kind caseCapacity, the water in g', () => {
    const record = {
      kind: 'caseCapacity',
      id: crypto.randomUUID(),
      name: 'Measured, fired once',
      saved: '2026-10-13T10:00:00.000Z',
      data: user,
    }
    expect(userRecord.safeParse(record).success).toBe(true)
  })
})

describe('loadWaterCapacity', () => {
  const measured = { waterCapacity: { value: 3.52 } }
  const stated = { waterCapacity: { value: 3.6 } }

  it('uses the capacity record of a load that also names a case record', () => {
    expect(loadWaterCapacity({ capacity: measured, case: stated })).toEqual({
      grams: 3.52,
      source: 'capacity',
    })
  })

  it('falls back to the stated capacity of the case record', () => {
    expect(loadWaterCapacity({ case: stated })).toEqual({ grams: 3.6, source: 'case' })
    expect(loadWaterCapacity({ capacity: undefined, case: stated })?.source).toBe('case')
  })

  it('takes the default of the cartridge after the capacity and the case record', () => {
    const cartridgeDefault = { waterCapacity: { value: 3.629 } }
    expect(loadWaterCapacity({ capacity: measured, case: stated, cartridgeDefault })).toEqual({
      grams: 3.52,
      source: 'capacity',
    })
    expect(loadWaterCapacity({ case: stated, cartridgeDefault })).toEqual({
      grams: 3.6,
      source: 'case',
    })
    expect(loadWaterCapacity({ cartridgeDefault })).toEqual({ grams: 3.629, source: 'default' })
  })

  it('is unknown without a capacity record and without a stated capacity', () => {
    expect(loadWaterCapacity({})).toBeUndefined()
    expect(loadWaterCapacity({ case: {} })).toBeUndefined()
  })
})

describe('defaultCapacity', () => {
  const capacities = [
    { id: 'c-published' },
    { id: 'a-estimate', provenance: { kind: 'derived' as const, sources: [{ title: 'Outline' }] } },
    { id: 'b-published' },
  ]

  it('takes the record the cartridge names over one that sorts first', () => {
    const cartridge = { defaults: { capacity: 'catalogue:c-published' } }
    expect(defaultCapacity(cartridge, capacities)?.id).toBe('c-published')
  })

  it('takes the first by id that is no estimate for a cartridge that names none', () => {
    expect(defaultCapacity({}, capacities)?.id).toBe('b-published')
  })

  it('gives no other record for a named record that is absent or an estimate', () => {
    for (const capacity of ['catalogue:d-absent', 'catalogue:a-estimate'])
      expect(defaultCapacity({ defaults: { capacity } }, capacities)).toBeUndefined()
  })
})
