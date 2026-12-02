import type { DataSet, SourceRecord } from '@rangefoundry/schema'
import { describe, expect, it } from 'vitest'
import { dataSetRule } from '../src/data-set-rule.ts'

const url = 'https://example.org/test-set/tree/0123456789abcdef0123456789abcdef01234567/data'
const set: DataSet = {
  id: 'test-set',
  title: 'Test Set project database',
  label: 'TST',
  idPrefix: 'tst',
  source: 'test-set-source',
  license: 'CC-BY-SA-4.0',
  attribution: 'Test Set records, CC BY-SA 4.0. Removal: https://example.org/catalog/issues',
  url,
  removalContact: 'https://example.org/catalog/issues',
  commit: '0123456789abcdef0123456789abcdef01234567',
  committed: '2026-11-23',
  counts: { manufacturers: 0, bullets: 1, powders: 0 },
}
const source: SourceRecord = {
  id: 'test-set-source',
  title: 'Test Set project database',
  url,
  license: 'CC-BY-SA-4.0',
}
const file = 'bullets/tst-a.json'
const citing = (...ids: (string | undefined)[]) => new Map([[file, ids]])

describe('dataSetRule', () => {
  it('passes a set whose source record has its license and URL and is cited alone', () => {
    expect(dataSetRule(set, source, [file], citing('test-set-source'))).toEqual([])
  })

  it('refuses a set source that is a listed non-maker source', () => {
    const listed = { ...set, source: 'synthetic-test-data' }
    const own = { ...source, id: 'synthetic-test-data' }
    expect(dataSetRule(listed, own, [file], citing('synthetic-test-data'))).toEqual([
      'set.json: source "synthetic-test-data" is a listed non-maker source',
    ])
  })

  it('refuses an attribution without the removal contact and a URL without the commit', () => {
    const other = 'https://example.org/test-set/data'
    const errors = dataSetRule(
      { ...set, attribution: 'Test Set records, CC BY-SA 4.0.', url: other },
      { ...source, url: other },
      [file],
      citing('test-set-source'),
    )
    expect(errors).toEqual([
      'set.json: attribution does not name the removal contact https://example.org/catalog/issues',
      'set.json: url does not name the commit 0123456789abcdef0123456789abcdef01234567',
    ])
  })

  it('refuses a source record without the license or URL of the set, or a missing one', () => {
    const moved = { id: source.id, title: source.title, url: 'https://example.org/elsewhere' }
    expect(dataSetRule(set, moved, [file], citing('test-set-source'))).toEqual([
      'sources/test-set-source.json: license is missing, set.json says CC-BY-SA-4.0',
      `sources/test-set-source.json: url is https://example.org/elsewhere, set.json says ${url}`,
    ])
    expect(dataSetRule(set, undefined, [], new Map())).toEqual([
      'sources/test-set-source.json: missing',
    ])
  })

  it('refuses a record that cites another source beside the set source', () => {
    const errors = ['maker-source', undefined].map((other) =>
      dataSetRule(set, source, [file], citing('test-set-source', other)),
    )
    const error = `${file}: cites a source other than the set's source "test-set-source"`
    expect(errors).toEqual([[error], [error]])
  })
})
