import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Bullet, DataSet, Powder, Provenance } from '@rangefoundry/schema'
import { buildCatalogue, buildSetCatalogue, openCatalogue } from '@rangefoundry/use-cases/catalog'
import { afterAll, describe, expect, it } from 'vitest'
import { writeStaticApi } from '../src/static.ts'
import { bundle } from './fixtures.ts'

const cited: Provenance = { kind: 'published', sources: [{ title: 'Test project database' }] }

const set: DataSet = {
  id: 'tst',
  title: 'Test project database',
  label: 'TST',
  idPrefix: 'tst',
  source: 'tst-source',
  license: 'CC-BY-SA-4.0',
  attribution: 'Records from the Test project database, licensed under CC BY-SA 4.0.',
  url: 'https://example.org/tst/tree/0123456789abcdef0123456789abcdef01234567/data',
  removalContact: 'https://example.org/catalog/issues',
  commit: '0123456789abcdef0123456789abcdef01234567',
  committed: '2026-11-23',
  counts: { manufacturers: 1, bullets: 3, powders: 3 },
}

const bullet = (id: string, manufacturer: string, name: string, mass: number): Bullet => ({
  id,
  manufacturer,
  name,
  diameter: { value: 7.82 },
  mass: { value: mass },
  nameOnly: true,
  provenance: cited,
})

const powder = (id: string, manufacturer: string, name: string): Powder => ({
  id,
  manufacturer,
  name,
  provenance: cited,
})

const base = {
  ...bundle,
  powders: [
    ...bundle.powders,
    { ...powder('example-c-n140', 'example-c', 'N140'), aliases: ['Old Forty'] },
  ],
}

const built = buildSetCatalogue(
  {
    set,
    manufacturers: [{ id: 'set-maker', name: 'Set Maker', provenance: cited }],
    bullets: [
      // 10.89 g as the built-in example-a-1, and 11.02 g (170.1 gr) for no twin
      bullet('tst-example-a-alpha', 'example-a', 'Alpha', 10.89),
      bullet('tst-example-a-zulu', 'example-a', 'Zulu', 11.02),
      bullet('tst-set-maker-one', 'set-maker', 'One', 9.72),
      {
        ...bullet('tst-example-a-old', 'example-a', 'Old', 9.72),
        retired: { commit: '89abcdef0123456789abcdef0123456789abcdef', date: '2026-11-30' },
      },
    ],
    powders: [
      powder('tst-example-a-fast', 'example-a', 'FAST'),
      powder('tst-example-c-old-forty', 'example-c', 'old-forty'),
      powder('tst-example-b-quick', 'example-b', 'Quick'),
    ],
  },
  base,
)
const catalogue = openCatalogue({ ...buildCatalogue(base), sets: [built] })

describe('a catalogue opened with a data set', () => {
  it('pages the merged bullet list in sort order, and counts and filters the set rows', () => {
    const page = (offset: number) => catalogue.bullets({ limit: 2, offset }).items.map((b) => b.id)
    expect(page(0)).toEqual(['tst-example-a-alpha', 'example-a-1'])
    expect(page(2)).toEqual(['tst-example-a-zulu', 'tst-set-maker-one'])
    expect(catalogue.bullets().total).toBe(4)
    expect(catalogue.bullets({ manufacturer: 'example-a' }).items.map((b) => b.id)).toEqual([
      'tst-example-a-alpha',
      'example-a-1',
      'tst-example-a-zulu',
    ])
    expect(catalogue.manufacturers().items.map((m) => m.id)).toEqual([
      'example-a',
      'example-b',
      'example-c',
      'example-f',
      'set-maker',
    ])
  })

  it('answers a set record by id, a retired one too', () => {
    expect(catalogue.get('bullet', 'tst-example-a-old')?.retired).toEqual({
      commit: '89abcdef0123456789abcdef0123456789abcdef',
      date: '2026-11-30',
    })
    expect(catalogue.get('powder', 'tst-example-b-quick')?.name).toBe('Quick')
  })

  it('finds the built-in records a set row is a related entry of', () => {
    const related = [...built.index.bullets, ...built.index.powders].map((r) => [
      r.item.id,
      r.related,
    ])
    expect(related).toEqual([
      ['tst-example-a-alpha', ['example-a-1']],
      ['tst-example-a-zulu', undefined],
      ['tst-set-maker-one', undefined],
      ['tst-example-a-fast', ['example-a-fast']],
      ['tst-example-b-quick', undefined],
      ['tst-example-c-old-forty', ['example-c-n140']],
    ])
  })
})

const dirs: string[] = []
const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), 'static-sets-'))
  dirs.push(dir)
  return dir
}
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true })
})

/** The files under `dir`, relative to it, sorted. */
const files = (dir: string) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name).slice(dir.length + 1))
    .sort()

describe('the static output of data sets', () => {
  const data = buildCatalogue(base)

  it('writes a set with its retired record and lists its excluded id and the removed sets', async () => {
    const out = tempDir()
    await writeStaticApi(data, out, {
      sets: [
        {
          set,
          source: {
            id: 'tst-source',
            title: 'Test project database',
            url: 'https://example.org/tst/tree/0123456789abcdef0123456789abcdef01234567/data',
            license: 'CC-BY-SA-4.0',
            origin: 'community',
          },
          excluded: ['tst-example-a-withdrawn'],
          data: built,
        },
      ],
      removed: [
        {
          id: 'gone',
          idPrefix: 'gone',
          title: 'Removed test data set',
          request: 'https://example.org/catalog/issues/2',
          date: '2026-11-30',
        },
      ],
    })
    const read = (file: string) => JSON.parse(readFileSync(join(out, file), 'utf8'))
    expect(readFileSync(join(out, 'catalogue/index.json'), 'utf8')).toBe(JSON.stringify(data.index))
    expect(files(join(out, 'catalogue/sets'))).toEqual([
      'index.json',
      'tst/bullets/tst-example-a-alpha.json',
      'tst/bullets/tst-example-a-old.json',
      'tst/bullets/tst-example-a-zulu.json',
      'tst/bullets/tst-set-maker-one.json',
      'tst/index.json',
      'tst/manufacturers/set-maker.json',
      'tst/powders/tst-example-a-fast.json',
      'tst/powders/tst-example-b-quick.json',
      'tst/powders/tst-example-c-old-forty.json',
      'tst/set.json',
      'tst/sources/tst-source.json',
    ])
    expect(read('catalogue/sets/index.json')).toEqual({
      sets: [
        {
          id: 'tst',
          title: 'Test project database',
          label: 'TST',
          idPrefix: 'tst',
          license: 'CC-BY-SA-4.0',
          excluded: ['tst-example-a-withdrawn'],
        },
      ],
      removed: [
        {
          id: 'gone',
          idPrefix: 'gone',
          title: 'Removed test data set',
          request: 'https://example.org/catalog/issues/2',
          date: '2026-11-30',
        },
      ],
    })
    const index = read('catalogue/sets/tst/index.json')
    expect(index.bullets.map((r: { item: { id: string } }) => r.item.id)).toEqual([
      'tst-example-a-alpha',
      'tst-example-a-zulu',
      'tst-set-maker-one',
    ])
    expect(index.bullets[0].origin).toBe('tst')
    expect(read('catalogue/sets/tst/bullets/tst-example-a-old.json').retired).toEqual({
      commit: '89abcdef0123456789abcdef0123456789abcdef',
      date: '2026-11-30',
    })
  })

  it('writes an empty data sets index without sets', async () => {
    const out = tempDir()
    await writeStaticApi(data, out)
    expect(files(join(out, 'catalogue/sets'))).toEqual(['index.json'])
    expect(JSON.parse(readFileSync(join(out, 'catalogue/sets/index.json'), 'utf8'))).toEqual({
      sets: [],
      removed: [],
    })
  })
})
