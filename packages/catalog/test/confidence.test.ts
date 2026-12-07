import type { Provenance, SourceRecord } from '@rangefoundry/schema'
import { describe, expect, it } from 'vitest'
import {
  checkConfidence,
  countConfidenceByKind,
  publisherMatchesCompany,
} from '../src/confidence.ts'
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

describe('company publisher matching', () => {
  it('matches company legal-form and industry-suffix variants without matching other companies', () => {
    expect(publisherMatchesCompany('Hodgdon Powder Co.', 'Hodgdon Powder Company')).toBe(true)
    expect(publisherMatchesCompany('RWS', 'RWS GmbH')).toBe(true)
    expect(publisherMatchesCompany('Explosia a.s.', 'Explosia a.s.')).toBe(true)
    expect(publisherMatchesCompany('Hodgdon Powder Co.', 'Accurate')).toBe(false)
    expect(publisherMatchesCompany('Explosia a.s.', 'Lovex')).toBe(false)
    expect(publisherMatchesCompany('Fixture Bullets', 'Fixture Powder Co.')).toBe(false)
  })
})

const brandPowderProvenance: Provenance = {
  kind: 'published',
  sources: [
    {
      title: 'Parent Co. product page',
      publisher: 'Parent Co.',
      origin: 'manufacturer',
      fields: ['grainForm'],
    },
    {
      title: 'Former Owner guide',
      publisher: 'Former Maker Inc.',
      origin: 'manufacturer',
      fields: ['propellantBase'],
    },
  ],
}

const brandOwnerProvenance: Provenance = {
  kind: 'published',
  sources: [
    {
      title: 'Parent Co. about page',
      publisher: 'Parent Co.',
      origin: 'manufacturer',
      fields: ['owner', 'formerOwners'],
    },
  ],
}

describe('brand-to-company ownership confidence mapping', () => {
  it('derives high for maker data of a mapped brand and medium for an unmapped brand', () => {
    const mapped = {
      ...bundle,
      manufacturers: [
        ...bundle.manufacturers,
        {
          id: 'mapped-brand',
          name: 'Mapped Brand',
          owner: 'Parent Company',
          formerOwners: ['Former Maker Inc.'],
          provenance: brandOwnerProvenance,
        },
        { id: 'unmapped-brand', name: 'Unmapped Brand' },
      ],
      powders: [
        {
          id: 'mapped-brand-1',
          manufacturer: 'mapped-brand',
          name: 'Mapped 1',
          grainForm: 'ball' as const,
          propellantBase: 'double' as const,
          provenance: brandPowderProvenance,
        },
        {
          id: 'unmapped-brand-1',
          manufacturer: 'unmapped-brand',
          name: 'Unmapped 1',
          grainForm: 'ball' as const,
          propellantBase: 'double' as const,
          provenance: brandPowderProvenance,
        },
      ],
    }
    expect(checkConfidence(mapped)).toEqual([])
    expect(countConfidenceByKind(mapped)['powders']).toEqual({
      high: 2,
      medium: 2,
      low: 0,
      total: 4,
    })
  })
})

const alSource = {
  title: 'Al sheet',
  publisher: 'Al',
  origin: 'manufacturer' as const,
  fields: ['aliases'],
}

const boundaryBundle = {
  ...bundle,
  manufacturers: [
    ...bundle.manufacturers,
    { id: 'al', name: 'Al' },
    { id: 'brand-x', name: 'Brand X' },
  ],
  powders: [
    {
      id: 'brand-x-1',
      manufacturer: 'brand-x',
      name: 'One',
      aliases: ['Al-200'],
      provenance: { kind: 'published' as const, sources: [alSource] },
    },
    {
      id: 'brand-x-2',
      manufacturer: 'brand-x',
      name: 'Two',
      aliases: ['Alpha 100'],
      provenance: { kind: 'published' as const, sources: [alSource] },
    },
  ],
  capacities: [
    {
      id: 'unattributed-cap',
      origin: 'catalogue' as const,
      cartridge: 'catalogue:alpha-rifle',
      waterCapacity: { value: 3.5 },
      provenance: {
        kind: 'published' as const,
        sources: [{ title: 'Brand X', publisher: 'Brand X', origin: 'manufacturer' as const }],
      },
    },
  ],
}

describe('alias word boundaries and fail-closed capacity', () => {
  it('requires word boundary on alias citations and fails closed without a manufacturer id', () => {
    expect(countConfidenceByKind(boundaryBundle)['powders']).toEqual({
      high: 1,
      medium: 1,
      low: 0,
      total: 2,
    })
    expect(countConfidenceByKind(boundaryBundle)['capacities']).toEqual({
      high: 0,
      medium: 1,
      low: 0,
      total: 1,
    })
  })
})
