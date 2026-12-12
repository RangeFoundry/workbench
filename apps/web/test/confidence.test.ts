import { describe, expect, it } from 'vitest'
import { computedConfidence, designValueConfidence, recordConfidence } from '../src/lib/confidence.ts'
import { classed, type FieldRow } from '../src/lib/record-fields.ts'

const record = {
  provenance: {
    kind: 'published' as const,
    sources: [
      {
        title: 'Maker sheet',
        publisher: 'Example Bullets',
        origin: 'manufacturer' as const,
        fields: ['length'],
      },
      { title: 'Forum table', origin: 'community' as const, fields: ['mass'] },
    ],
  },
}
const row = (r: Partial<FieldRow>) => ({ label: { verbatim: 'x' }, ...r }) as FieldRow

describe('the class beside a record value', () => {
  it('of a computed value is never above its lowest input', () => {
    expect(classed(row({ from: ['length'] }), record, 'Example Bullets').confidence?.class).toBe('medium')
    // an input without a class leaves the computed value without one
    expect(classed(row({ from: ['length', 'diameter'] }), record).confidence).toBeUndefined()
    expect(computedConfidence([{ class: 'low', notes: [] }])?.class).toBe('low')
  })
})

it('a length estimated from other values is low, whoever computed it', () => {
  const estimated = {
    provenance: {
      kind: 'published' as const,
      sources: [
        {
          title: 'Maker sheet',
          publisher: 'Example Bullets',
          origin: 'manufacturer' as const,
          kind: 'computed' as const,
          // the data set converter's source for a length and boat tail it estimated together
          fields: ['length', 'base'],
        },
      ],
    },
  }
  expect(recordConfidence(estimated, 'length', 'Example Bullets')?.class).toBe('low')
})

describe('the class of a design value', () => {
  const base = { status: 'found', record }
  it('is low from a photo, the user value where it is typed, else the base value', () => {
    const photo = { values: { length: { value: 30.1 } } }
    expect(designValueConfidence({ overrides: { length: { value: 30.1 } }, photo }, base, 'length')?.class).toBe('low')
    expect(designValueConfidence({ overrides: { length: { value: 30.4 } }, photo }, base, 'length')?.class).toBe(
      'medium',
    )
    expect(designValueConfidence({}, base, 'length', 'Example Bullets')?.class).toBe('high')
    expect(designValueConfidence({}, base, 'diameter')).toBeUndefined()
  })
})
