import { describe, expect, it } from 'vitest'
import { dataSet } from '../src/index.ts'

const manifest = {
  id: 'test-set',
  title: 'Test Set project database',
  label: 'TST',
  idPrefix: 'tst',
  source: 'test-set-source',
  license: 'CC-BY-SA-4.0',
  attribution: 'Records from the Test Set project database, licensed under CC BY-SA 4.0.',
  url: 'https://example.org/test-set/data',
  removalContact: 'https://example.org/catalog/issues',
  commit: '0123456789abcdef0123456789abcdef01234567',
  committed: '2026-11-23',
  counts: { manufacturers: 1, bullets: 2, powders: 1 },
}

const paths = (json: object) =>
  dataSet.safeParse(json).error?.issues.map((i) => i.path.join('.') || i.code)

describe('dataSet', () => {
  it('accepts a manifest', () => {
    expect(dataSet.parse(manifest)).toEqual(manifest)
  })

  it('refuses a short commit, a license that is no SPDX id, a negative count and an unknown key', () => {
    expect(paths({ ...manifest, commit: '0123456' })).toEqual(['commit'])
    expect(paths({ ...manifest, license: 'CC BY-SA 4.0' })).toEqual(['license'])
    expect(paths({ ...manifest, counts: { ...manifest.counts, bullets: -1 } })).toEqual([
      'counts.bullets',
    ])
    expect(paths({ ...manifest, homepage: 'https://example.org/' })).toEqual(['unrecognized_keys'])
  })
})
