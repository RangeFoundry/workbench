import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readDataSets } from '../../../packages/catalog-files/src/records.ts'
import { readRecords } from '../../src/catalog/catalog-records.ts'

const e2eSets = join(import.meta.dirname, '../../../apps/e2e/fixtures/data-sets')
const { bundle: catalog } = readRecords()

describe('readDataSets', () => {
  it('reads the shipped synthetic set with its retired record, its excluded id and the removed set', () => {
    const { sets, removed, errors } = readDataSets(e2eSets, catalog)
    expect(errors).toEqual([])
    expect(sets.map((s) => [s.set.id, s.source.id, s.excluded])).toEqual([
      ['demo', 'demo-source', ['demo-demo-maker-withdrawn-30-180-gr']],
    ])
    const retired = sets[0]?.records.bullets.map((b) => [b.id, b.retired?.commit ?? null])
    expect(Object.fromEntries(retired ?? [])).toEqual({
      'demo-demo-maker-boat-tail-30-178-gr': null,
      'demo-demo-maker-flat-30-150-gr': null,
      'demo-demo-maker-lead-25-85-gr': '89abcdef0123456789abcdef0123456789abcdef',
    })
    expect(removed).toEqual([
      {
        id: 'gone',
        idPrefix: 'gone',
        title: 'Removed demo data set',
        request: 'https://example.org/catalog/issues/2',
        date: '2026-11-30',
      },
    ])
  })

  it.each([
    ['one list', (entries: object[]) => entries],
    ['the importer ledger by kind', (entries: object[]) => ({ bullets: entries, powders: [] })],
  ])('reports an excluded id that still has a record, in %s', (_, shape) => {
    const dir = mkdtempSync(join(tmpdir(), 'data-sets-'))
    try {
      cpSync(e2eSets, dir, { recursive: true })
      const ids = join(dir, 'demo', 'ids.json')
      const ledger = JSON.parse(readFileSync(ids, 'utf8')) as Record<string, unknown>[]
      const marked = ledger.map((e) =>
        e.id === 'demo-demo-maker-flat-30-150-gr' ? { ...e, excluded: 'https://example.org/r' } : e,
      )
      writeFileSync(ids, JSON.stringify(shape(marked)))
      expect(readDataSets(dir, catalog).errors).toEqual([
        'sets/demo/ids.json: excluded id "demo-demo-maker-flat-30-150-gr" still has a record',
      ])
    } finally {
      rmSync(dir, { recursive: true })
    }
  })

  it('reads no set root that the switch does not ship', () => {
    const dir = mkdtempSync(join(tmpdir(), 'data-sets-'))
    try {
      cpSync(join(e2eSets, 'demo'), join(dir, 'demo'), { recursive: true })
      writeFileSync(join(dir, 'sets.json'), JSON.stringify({ shipped: [], removed: [] }))
      expect(readDataSets(dir, catalog)).toEqual({ sets: [], removed: [], errors: [] })
    } finally {
      rmSync(dir, { recursive: true })
    }
  })
})
