import { describe, expect, it } from 'vitest'
import { lowered, recordClass, valueConfidence, valuePaths } from '../src/index.ts'

const maker = {
  title: 'Maker sheet',
  publisher: 'Example Bullets Inc.',
  origin: 'manufacturer' as const,
}
const cip = { title: 'C.I.P. TDCC', origin: 'standard' as const }
const forum = { title: 'Forum table', origin: 'community' as const }
const unstated = { title: 'Magazine article' }

const classOf = (sources: object[], path = 'mass', kind = 'published', by = 'Example Bullets') =>
  valueConfidence({ provenance: { kind, sources } as never }, path, by)?.class

describe('the class of a value from its sources', () => {
  it('is high only where the maker of the component or a standards body published or measured it', () => {
    expect(classOf([maker])).toBe('high')
    // a maker's table of another maker's component is a third party's
    expect(classOf([maker], 'mass', 'published', 'Other Powder Co.')).toBe('medium')
    expect(classOf([maker], 'mass', 'published', 'Example')).toBe('high')
    expect(classOf([maker], 'mass', 'published', 'Exam')).toBe('medium')
    expect(classOf([{ ...maker, publisher: undefined }])).toBe('medium')
    expect(classOf([cip])).toBe('high')
    expect(classOf([maker], 'mass', 'measured')).toBe('high')
    expect(classOf([forum])).toBe('medium')
    expect(classOf([{ ...unstated, origin: 'public' }])).toBe('medium')
    expect(classOf([unstated])).toBe('medium')
  })

  it('is at most medium for a derived, computed or fitted value, whoever stands behind it', () => {
    for (const kind of ['derived', 'computed', 'fitted']) expect(classOf([{ ...maker, kind }])).toBe('medium')
    expect(classOf([maker], 'mass', 'fitted')).toBe('medium')
  })

  it('takes the lowered class with its reason, and never a higher one', () => {
    expect(classOf([{ ...maker, lowered: { class: 'low', reason: 'lot unknown' } }])).toBe('low')
    expect(classOf([{ ...maker, lowered: { class: 'medium', reason: 'unit unknown' } }])).toBe('medium')
    // a lowering to the class it has, or above it, changes nothing
    expect(classOf([{ ...forum, lowered: { class: 'medium', reason: 'x' } }])).toBe('medium')
    expect(lowered.safeParse({ class: 'high', reason: 'x' }).success).toBe(false)
  })

  it('is the lowest of the sources that name the value or the whole record', () => {
    const named = [{ ...maker, fields: ['mass'] }, { ...forum, fields: ['mass', 'length'] }, cip]
    expect(classOf(named, 'mass')).toBe('medium')
    expect(classOf(named, 'diameter')).toBe('high')
    expect(classOf([{ ...maker, fields: ['base'] }, cip], 'base.length')).toBe('high')
    expect(classOf([{ ...maker, fields: ['base'] }, forum], 'base.length')).toBe('medium')
    // a group of values is no higher than the lowest source of a value in it
    expect(
      classOf(
        [
          { ...maker, fields: ['base'] },
          { ...forum, fields: ['base.length'] },
        ],
        'base',
      ),
    ).toBe('medium')
  })

  it('cannot be derived without a source that supports the value', () => {
    expect(classOf([{ ...maker, fields: ['mass'] }], 'length')).toBeUndefined()
    expect(valueConfidence({}, 'mass')).toBeUndefined()
  })
})

it('the values of a record are its leaves that hold a number', () => {
  expect(
    valuePaths({
      id: 'x',
      name: 'Test',
      mass: { value: 10, raw: '154 gr' },
      base: { type: 'boat-tail', length: { value: 4 } },
      ballisticCoefficients: [{ dragModel: 'G1', value: 0.5 }],
      interior: { model: 'm3', gamma: 1.24, covolume: { value: 0.001 } },
      provenance: { kind: 'published', sources: [maker] },
    }),
  ).toEqual(['mass', 'base.length', 'ballisticCoefficients', 'interior.gamma', 'interior.covolume'])
})

const record = (sources: object[], more: object = {}) =>
  ({ mass: { value: 1 }, length: { value: 2 }, provenance: { kind: 'published', sources }, ...more }) as never

describe('the class of a whole record', () => {
  it('is the lowest class of its values', () => {
    expect(recordClass(record([maker]), 'Example Bullets')).toBe('high')
    expect(recordClass(record([maker, { ...forum, fields: ['mass'] }]), 'Example Bullets')).toBe('medium')
    expect(
      recordClass(
        record([{ ...maker, lowered: { class: 'low', reason: 'lot unknown' }, fields: ['mass'] }]),
        'Example Bullets',
      ),
    ).toBe('low')
  })

  it('is low where the length is an estimate, and read from the sources where no value holds a number', () => {
    const estimate = { title: 'Computed', kind: 'computed' as const, fields: ['length'] }
    expect(recordClass(record([maker, estimate]), 'Example Bullets')).toBe('low')
    expect(
      recordClass({ name: 'Example', provenance: { kind: 'published', sources: [maker] } } as never, 'Other'),
    ).toBe('medium')
    expect(recordClass({ mass: { value: 1 } } as never)).toBeUndefined()
    // a source for other fields does not classify a number it does not cover
    expect(recordClass(record([{ ...cip, fields: ['name'] }]))).toBeUndefined()
  })
})
