import { describe, expect, it } from 'vitest'
import {
  derivedConfidence,
  fieldConfidence,
  lowestConfidence,
  provenance,
  publisherMatchesCompany,
  recordConfidenceOptions,
  recordFieldConfidences,
  source,
  sourceBaseConfidence,
  sourceConfidence,
  sourceRecord,
} from '../src/index.ts'

describe('confidence derivation', () => {
  it('derives high, medium and low from provenance kind, origin and method', () => {
    expect(sourceBaseConfidence({ title: 'Maker', origin: 'manufacturer' }, 'published')).toBe(
      'high',
    )
    expect(sourceBaseConfidence({ title: 'C.I.P.', origin: 'standard' }, 'published')).toBe('high')
    expect(sourceBaseConfidence({ title: 'Magazine', origin: 'third-party' }, 'published')).toBe(
      'medium',
    )
    expect(sourceBaseConfidence({ title: 'Wiki', origin: 'public' }, 'published')).toBe('medium')
    expect(sourceBaseConfidence({ title: 'Forum', origin: 'community' }, 'published')).toBe(
      'medium',
    )
    expect(sourceBaseConfidence({ title: 'Own', method: 'caliper' }, 'measured')).toBe('high')
    expect(sourceBaseConfidence({ title: 'Own', method: 'water-capacity' }, 'measured')).toBe(
      'high',
    )
    expect(
      sourceBaseConfidence({ title: 'Forum', origin: 'community', method: 'caliper' }, 'measured'),
    ).toBe('medium')
    expect(sourceBaseConfidence({ title: 'Photo', method: 'photo' }, 'measured')).toBe('low')
    expect(sourceBaseConfidence({ title: 'Maker', origin: 'manufacturer' }, 'fitted')).toBe(
      'medium',
    )
    expect(sourceBaseConfidence({ title: 'Chrono', method: 'chronograph' }, 'fitted')).toBe(
      'medium',
    )
    expect(sourceBaseConfidence({ title: 'Wiki', origin: 'public' }, 'fitted')).toBe('low')
    expect(sourceBaseConfidence({ title: 'Maker', origin: 'manufacturer' }, 'derived')).toBe(
      'medium',
    )
    expect(sourceBaseConfidence({ title: 'Community', origin: 'community' }, 'computed')).toBe(
      'low',
    )
  })

  it('never derives a value above its lowest input', () => {
    expect(derivedConfidence(['high', 'high'])).toBe('medium')
    expect(derivedConfidence(['high', 'medium'])).toBe('low')
    expect(derivedConfidence(['medium'])).toBe('low')
    expect(derivedConfidence(['high', 'low'])).toBe('low')
    expect(derivedConfidence([])).toBeUndefined()
    expect(lowestConfidence(['high', 'medium'])).toBe('medium')
    expect(lowestConfidence(['high', 'low', 'medium'])).toBe('low')
    expect(lowestConfidence([])).toBeUndefined()
  })
})

describe('field confidence chains', () => {
  it('resolves field specificity, derivedFrom chains and lowering reasons', () => {
    const p = provenance.parse({
      kind: 'published',
      sources: [
        { title: 'Maker sheet', origin: 'manufacturer' },
        {
          title: 'Wikipedia',
          origin: 'public',
          fields: ['defaults.primerSize'],
          lowerConfidence: { to: 'low', reason: 'Unverified secondary citation' },
        },
        {
          title: 'Solver',
          kind: 'computed',
          fields: ['thermochemistry'],
          derivedFrom: ['composition'],
        },
      ],
    })
    expect(fieldConfidence(p, 'values')?.confidence).toBe('high')
    expect(fieldConfidence(p, 'defaults.primerSize')).toMatchObject({
      confidence: 'low',
      base: 'medium',
      reasons: ['Unverified secondary citation'],
    })
    expect(fieldConfidence(p, 'thermochemistry.impetus')).toMatchObject({
      confidence: 'medium',
      base: 'medium',
      derivedFrom: ['composition'],
    })
    const batch = recordFieldConfidences(p, ['values', 'thermochemistry.gamma'])
    expect(batch.unresolved).toEqual([])
    expect(batch.fields.get('values')?.confidence).toBe('high')
    expect(batch.fields.get('thermochemistry.gamma')?.confidence).toBe('medium')
  })
})

describe('derivedFrom lowering', () => {
  it('lowers derived confidence to low when any derivedFrom input is medium', () => {
    const p = provenance.parse({
      kind: 'published',
      sources: [
        { title: 'Community DB', origin: 'community', fields: ['composition'] },
        {
          title: 'Solver',
          kind: 'computed',
          fields: ['thermochemistry'],
          derivedFrom: ['composition'],
        },
      ],
    })
    expect(fieldConfidence(p, 'composition')?.confidence).toBe('medium')
    expect(fieldConfidence(p, 'thermochemistry')?.confidence).toBe('low')
  })
})

describe('provenance basis validation', () => {
  it('refuses provenance whose confidence cannot be derived', () => {
    expect(
      provenance.safeParse({ kind: 'published', sources: [{ title: 'No origin' }] }).success,
    ).toBe(false)
    expect(
      provenance.safeParse({ kind: 'measured', sources: [{ title: 'No method' }] }).success,
    ).toBe(false)
    expect(
      provenance.safeParse({ kind: 'derived', sources: [{ title: 'No inputs' }] }).success,
    ).toBe(false)
    expect(provenance.safeParse({ kind: 'fitted', sources: [{ title: 'No basis' }] }).success).toBe(
      false,
    )
  })
})

describe('provenance lowering validation', () => {
  it('refuses raising confidence via lowerConfidence', () => {
    const photo = provenance.safeParse({
      kind: 'measured',
      sources: [
        {
          title: 'Photo',
          method: 'photo',
          lowerConfidence: { to: 'medium', reason: 'Looks close' },
        },
      ],
    })
    expect(photo.success).toBe(false)
    const derived = provenance.safeParse({
      kind: 'published',
      sources: [
        { title: 'Community', origin: 'community', fields: ['a'] },
        {
          title: 'Derived from medium',
          kind: 'derived',
          fields: ['b'],
          derivedFrom: ['a'],
          lowerConfidence: { to: 'medium', reason: 'Try raising low to medium' },
        },
      ],
    })
    expect(derived.success).toBe(false)
  })
})

describe('provenance derivedFrom validation', () => {
  it('refuses circular, missing or wrong-kind derivedFrom references', () => {
    const circular = provenance.safeParse({
      kind: 'derived',
      sources: [
        { title: 'A', fields: ['a'], derivedFrom: ['b'] },
        { title: 'B', fields: ['b'], derivedFrom: ['a'] },
      ],
    })
    expect(circular.success).toBe(false)
    const missing = provenance.safeParse({
      kind: 'published',
      sources: [
        { title: 'Maker', origin: 'manufacturer', fields: ['diameter'] },
        { title: 'Solver', kind: 'computed', fields: ['length'], derivedFrom: ['missing'] },
      ],
    })
    expect(missing.success).toBe(false)
    const wrongKind = provenance.safeParse({
      kind: 'published',
      sources: [
        { title: 'Maker', origin: 'manufacturer', fields: ['a'] },
        { title: 'Bad', origin: 'manufacturer', fields: ['b'], derivedFrom: ['a'] },
      ],
    })
    expect(wrongKind.success).toBe(false)
  })
})

describe('diamond derivedFrom DAG scaling', () => {
  it('validates a 40-layer diamond derivedFrom DAG linearly without exponential blowup', () => {
    const sources: Array<Record<string, unknown>> = [
      { title: 'Root', kind: 'published', origin: 'manufacturer', fields: ['f0'] },
    ]
    for (let i = 1; i <= 40; i += 1) {
      const prev = `f${i - 1}`
      sources.push(
        { title: `A${i}`, kind: 'derived', fields: [`a${i}`], derivedFrom: [prev, prev] },
        { title: `B${i}`, kind: 'derived', fields: [`b${i}`], derivedFrom: [prev, prev] },
        { title: `F${i}`, kind: 'derived', fields: [`f${i}`], derivedFrom: [`a${i}`, `b${i}`] },
      )
    }
    const parsed = provenance.parse({ kind: 'derived', sources })
    expect(fieldConfidence(parsed, 'f0')?.confidence).toBe('high')
    expect(fieldConfidence(parsed, 'a1')?.confidence).toBe('medium')
    expect(fieldConfidence(parsed, 'f40')?.confidence).toBe('low')
  })
})

describe('maker license validation', () => {
  it('refuses a project SPDX license or bare LicenseRef- on origin manufacturer in source, provenance and sourceRecord', () => {
    const bad = { title: 'Maker table', origin: 'manufacturer', license: 'CC-BY-SA-4.0' }
    const bare = {
      title: 'Maker table',
      origin: 'manufacturer',
      license: 'LicenseRef-',
      terms: 'https://example.org/terms',
    }
    const noTerms = {
      title: 'Maker table',
      origin: 'manufacturer',
      license: 'LicenseRef-Maker-Terms',
    }
    const own = { ...noTerms, terms: 'https://example.org/terms' }
    expect(source.safeParse(bad).success).toBe(false)
    expect(source.safeParse(bare).success).toBe(false)
    expect(source.safeParse(own).success).toBe(true)
    expect(provenance.safeParse({ kind: 'published', sources: [bad] }).success).toBe(false)
    expect(provenance.safeParse({ kind: 'published', sources: [bare] }).success).toBe(false)
    expect(provenance.safeParse({ kind: 'published', sources: [noTerms] }).success).toBe(false)
    expect(provenance.safeParse({ kind: 'published', sources: [own] }).success).toBe(true)
    expect(sourceRecord.safeParse({ id: 'maker-src', ...bad }).success).toBe(false)
    expect(sourceRecord.safeParse({ id: 'maker-src', ...bare }).success).toBe(false)
    expect(
      sourceRecord.safeParse({
        id: 'maker-src',
        title: 'Maker table',
        origin: 'manufacturer',
        terms: 'https://example.org/terms',
      }).success,
    ).toBe(true)
  })
})

describe('maker ownership derivation options', () => {
  it('downgrades unmatched maker sources while preserving lowering rules and refusing raises', () => {
    const p = provenance.parse({
      kind: 'published',
      sources: [
        {
          title: 'Other company sheet',
          publisher: 'Other Co.',
          origin: 'manufacturer',
          fields: ['grainForm'],
        },
        {
          title: 'Other company manual',
          publisher: 'Other Co.',
          origin: 'manufacturer',
          kind: 'fitted',
          fields: ['interior'],
          lowerConfidence: { to: 'medium', reason: 'Single-cartridge fit' },
        },
      ],
    })
    const reject = { isMakerSource: () => false }
    expect(fieldConfidence(p, 'grainForm', reject)?.confidence).toBe('medium')
    expect(fieldConfidence(p, 'interior', reject)).toMatchObject({
      confidence: 'low',
      reasons: ['Single-cartridge fit'],
    })
    const accept = { isMakerSource: () => true }
    expect(fieldConfidence(p, 'grainForm', accept)?.confidence).toBe('high')
    expect(fieldConfidence(p, 'interior', accept)?.confidence).toBe('medium')
    expect(
      sourceConfidence(
        {
          title: 'Photo',
          method: 'photo',
          lowerConfidence: { to: 'medium', reason: 'Illegal raise' },
        },
        'measured',
        undefined,
        reject,
      ),
    ).toBeUndefined()
  })
})

describe('company matching and recordConfidenceOptions', () => {
  it('handles legal suffixes, spacing, transitive owners, product licensees and fail-closed records', () => {
    expect(publisherMatchesCompany('NOBELSPORT SA', 'Nobel Sport')).toBe(true)
    expect(publisherMatchesCompany('Colt CZ Group S.E.', 'Colt CZ Group SE')).toBe(true)
    expect(publisherMatchesCompany('Sellier & Bellot Int. a.s.', 'Sellier & Bellot')).toBe(true)
    const makers = new Map([
      [
        'parent',
        {
          id: 'parent',
          name: 'Parent Co.',
          owner: 'Holding S.A.',
          formerOwners: ['Old Parent Co.'],
          licensees: { powders: 'Parent Licensee' },
        },
      ],
      ['sub', { id: 'sub', name: 'Sub Brand', owner: 'Parent Co.' }],
      ['licensed', { id: 'licensed', name: 'Licensed', licensees: { powders: 'Powder Licensee' } }],
    ])
    const subOpts = recordConfidenceOptions('powders', { manufacturer: 'sub' }, makers)
    expect(subOpts.isMakerSource?.({ publisher: 'Holding S.A.' })).toBe(true)
    expect(subOpts.isMakerSource?.({ publisher: 'Old Parent Co.' })).toBe(false)
    expect(subOpts.isMakerSource?.({ publisher: 'Parent Licensee' })).toBe(false)
    const powderLic = recordConfidenceOptions('powders', { manufacturer: 'licensed' }, makers)
    const bulletLic = recordConfidenceOptions('bullets', { manufacturer: 'licensed' }, makers)
    expect(powderLic.isMakerSource?.({ publisher: 'Powder Licensee' })).toBe(true)
    expect(bulletLic.isMakerSource?.({ publisher: 'Powder Licensee' })).toBe(false)
    const noMaker = recordConfidenceOptions('capacities', {}, makers)
    expect(noMaker.isMakerSource?.({ publisher: 'Parent Co.' })).toBe(false)
  })
})
