import type { Provenance, SourceRecord } from '@rangefoundry/schema'
import { describe, expect, it } from 'vitest'
import { checkConfidence, countConfidenceByKind } from '../src/confidence.ts'
import { checkRecords } from '../src/records.ts'
import { resolveRecord, sourceIndex } from '../src/sources.ts'
import { bundle } from './bundle.ts'

describe('checkConfidence', () => {
  it('accepts a valid bundle and reports exact value counts by class and kind', () => {
    expect(checkConfidence(bundle)).toEqual([])
    const counts = countConfidenceByKind(bundle)
    expect(counts['cartridges']).toEqual({ high: 19, medium: 0, low: 0, total: 19 })
    expect(counts['powders']).toEqual({ high: 0, medium: 0, low: 1, total: 1 })
    expect(counts['capacities']).toEqual({ high: 3, medium: 0, low: 0, total: 3 })
  })

  it('refuses a record field whose confidence cannot be derived', () => {
    const missingOrigin: Provenance = { kind: 'published', sources: [{ title: 'Unattributed' }] }
    const badCapacity = {
      ...bundle,
      capacities: bundle.capacities.map((c) => ({ ...c, provenance: missingOrigin })),
    }
    expect(
      checkRecords({ bundle: badCapacity, published: [], loadTables: {}, singleRoot: true }).errors,
    ).toContain(
      'capacities/alpha-rifle-test.json: provenance.sources.0.origin: a published source needs an origin to derive its confidence class',
    )

    const uncovered = {
      ...bundle,
      capacities: bundle.capacities.map((c) => ({
        ...c,
        provenance: {
          kind: 'published' as const,
          sources: [{ title: 'Partial', origin: 'public' as const, fields: ['fillLevel'] }],
        },
      })),
    }
    expect(checkConfidence(uncovered)).toContain(
      'capacities/alpha-rifle-test.json: field waterCapacity has no derivable confidence class',
    )
  })
})

describe('checkConfidence derivedFrom', () => {
  it('refuses a derivedFrom path that does not exist on the record', () => {
    const dangling = {
      ...bundle,
      bullets: bundle.bullets.map((b) => ({
        ...b,
        provenance: {
          kind: 'published' as const,
          sources: [
            { title: 'Maker', origin: 'manufacturer' as const },
            {
              title: 'Derived',
              kind: 'derived' as const,
              fields: ['mass'],
              derivedFrom: ['nonexistentField'],
            },
          ],
        },
      })),
    }
    expect(checkConfidence(dangling)).toContain(
      'bullets/example-a-1.json: source "Derived" derivedFrom missing field nonexistentField',
    )
    const protoKey = {
      ...bundle,
      bullets: bundle.bullets.map((b) => ({
        ...b,
        provenance: {
          kind: 'published' as const,
          sources: [
            { title: 'Maker', origin: 'manufacturer' as const },
            {
              title: 'Derived',
              kind: 'derived' as const,
              fields: ['mass'],
              derivedFrom: ['toString'],
            },
          ],
        },
      })),
    }
    expect(checkConfidence(protoKey)).toContain(
      'bullets/example-a-1.json: source "Derived" derivedFrom missing field toString',
    )
  })
})

describe('resolveRecord conservative merging', () => {
  const shared: SourceRecord = {
    id: 'shared-source',
    title: 'Shared table',
    origin: 'public',
    method: 'photo',
    lowerConfidence: { to: 'low', reason: 'Source figures disagree' },
  }

  it('never lets a source reference raise a source record lowering or measurement method', () => {
    const index = sourceIndex([shared])
    const errors: string[] = []
    const record = resolveRecord(
      {
        id: 'cap-1',
        provenance: {
          kind: 'measured',
          sources: [
            {
              source: 'shared-source',
              method: 'caliper',
              lowerConfidence: { to: 'medium', reason: 'Secondary note' },
            },
          ],
        },
      },
      index,
      'capacities/cap-1.json',
      errors,
    ) as { provenance: Provenance }
    expect(errors).toEqual([
      'capacities/cap-1.json: provenance.sources.0.method: cannot raise measurement method from photo to caliper',
    ])
    expect(record.provenance.sources[0]?.method).toBe('photo')
    expect(record.provenance.sources[0]?.lowerConfidence).toEqual({
      to: 'low',
      reason: 'Secondary note; Source figures disagree',
    })
  })
})
