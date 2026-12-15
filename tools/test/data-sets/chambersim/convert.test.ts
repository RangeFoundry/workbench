import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { convert, makerMap } from '../../../src/data-sets/chambersim/convert.ts'
import { main, readDataFolder, readMakers } from '../../../src/data-sets/chambersim/run.ts'
import { parseSource } from '../../../src/data-sets/chambersim/source-schema.ts'

const fixture = join(import.meta.dirname, 'fixture-a', 'data')
const commit = '0123456789abcdef0123456789abcdef01234567'
const at = { commit, committed: '2026-11-23' }
const url = `https://github.com/Schildkroet/ChamberSim-Reloaded/tree/${commit}/data`
const source = 'chambersim-reloaded-project-database'
const cite = (fields: string[], extra: object = {}) => ({
  source,
  url,
  retrieved: '2026-11-23',
  fields,
  ...extra,
})
const published = (...sources: object[]) => ({ kind: 'published', sources })

describe('convert', () => {
  const set = convert(parseSource(readDataFolder(fixture)), at, readMakers())

  it('converts the bullets of fixture A', () => {
    expect(set.bullets).toEqual([
      {
        id: 'csr-fixture-arms-test-30-110-gr',
        manufacturer: 'fixture-arms',
        name: 'Test .30 110 gr',
        caliber: '.308',
        diameter: { value: 7.82 },
        mass: { value: 7.1278801 },
        length: { value: 17 },
        nameOnly: true,
        provenance: published(
          cite(['diameter', 'mass', 'length'], {
            note: 'Checked against a real bullet by a ChamberSim Reloaded user',
          }),
        ),
      },
      {
        id: 'csr-fixture-arms-test-6-5-140-gr',
        manufacturer: 'fixture-arms',
        name: 'Test 6.5 140 gr',
        caliber: '.264',
        diameter: { value: 6.71 },
        mass: { value: 9.0718474 },
        length: { value: 33 },
        ballisticCoefficients: [{ dragModel: 'G7', value: 0.3 }],
        nameOnly: true,
        provenance: published(cite(['diameter', 'mass', 'length', 'ballisticCoefficients'])),
      },
      {
        id: 'csr-fixture-arms-test-9-3-286-gr',
        manufacturer: 'fixture-arms',
        name: 'Test 9.3 286 gr',
        caliber: '.366',
        diameter: { value: 9.3 },
        mass: { value: 18.53248826 },
        length: { value: 32.5 },
        base: { type: 'boat-tail', diameter: { value: 8.6 } },
        note: "Length from the maker's product page; boat tail not published, estimated (base 0.92 x diameter)",
        nameOnly: true,
        provenance: published(
          cite(['diameter', 'mass', 'length']),
          cite(['base'], {
            kind: 'computed',
            note: "Length from the maker's product page; boat tail not published, estimated (base 0.92 x diameter)",
          }),
        ),
      },
      {
        id: 'csr-hornady-test-224-55-gr-fmj',
        manufacturer: 'hornady',
        name: 'Test .224 55 gr FMJ',
        caliber: '.224',
        diameter: { value: 5.69 },
        mass: { value: 3.56394005 },
        length: { value: 18.5 },
        note: 'Length estimated from mass, diameter and bullet type (fmj), about 10 % uncertain',
        nameOnly: true,
        provenance: published(
          cite(['diameter', 'mass']),
          cite(['length'], {
            kind: 'computed',
            note: 'Length estimated from mass, diameter and bullet type (fmj), about 10 % uncertain',
          }),
        ),
      },
      {
        id: 'csr-hornady-test-224-75-gr-bt',
        manufacturer: 'hornady',
        name: 'Test .224 75 gr BT',
        caliber: '.224',
        diameter: { value: 5.69 },
        mass: { value: 4.85991825 },
        length: { value: 25.1 },
        base: { type: 'boat-tail' },
        nameOnly: true,
        provenance: published(cite(['diameter', 'mass', 'length', 'base'])),
      },
      {
        id: 'csr-hornady-test-308-150-gr',
        manufacturer: 'hornady',
        name: 'Test .308 150 gr',
        caliber: '.308',
        diameter: { value: 7.82 },
        mass: { value: 9.7198365 },
        length: { value: 28.4 },
        ballisticCoefficients: [{ dragModel: 'G1', value: 0.4 }],
        nameOnly: true,
        provenance: published(cite(['diameter', 'mass', 'length', 'ballisticCoefficients'])),
      },
      {
        id: 'csr-hornady-test-308-168-gr-bt',
        manufacturer: 'hornady',
        name: 'Test .308 168 gr BT',
        caliber: '.308',
        diameter: { value: 7.82 },
        mass: { value: 10.88621688 },
        length: { value: 31.2 },
        base: { type: 'boat-tail', diameter: { value: 6.4 }, length: { value: 3.1 } },
        ballisticCoefficients: [
          { dragModel: 'G1', value: 0.475 },
          { dragModel: 'G7', value: 0.24 },
        ],
        note: 'Length measured with a caliper on the bullet, validated',
        nameOnly: true,
        provenance: published(
          cite(['diameter', 'mass', 'length', 'base', 'ballisticCoefficients'], {
            note: 'Checked against a real bullet by a ChamberSim Reloaded user',
          }),
        ),
      },
      {
        id: 'csr-missouri-bullet-test-356-125-gr-rn',
        manufacturer: 'missouri-bullet',
        name: 'Test .356 125 gr RN',
        caliber: '.356',
        diameter: { value: 9.07 },
        mass: { value: 8.09986375 },
        length: { value: 14.6 },
        construction: { raw: 'lead', core: { material: 'lead' } },
        note: 'Length estimated from mass, diameter and bullet type (lead), about 10 % uncertain',
        nameOnly: true,
        provenance: published(
          cite(['diameter', 'mass', 'construction']),
          cite(['length'], {
            kind: 'computed',
            note: 'Length estimated from mass, diameter and bullet type (lead), about 10 % uncertain',
          }),
        ),
      },
      {
        id: 'csr-missouri-bullet-test-357-158-gr-hb',
        manufacturer: 'missouri-bullet',
        name: 'Test .357 158 gr HB',
        caliber: '.357',
        diameter: { value: 9.09 },
        mass: { value: 10.23822778 },
        length: { value: 17.4 },
        note: 'Length measured with a caliper on the bullet, validated; hollow base',
        nameOnly: true,
        provenance: published(
          cite(['diameter', 'mass', 'length'], {
            note: 'Checked against a real bullet by a ChamberSim Reloaded user',
          }),
        ),
      },
      {
        id: 'csr-missouri-bullet-test-452-230-gr',
        manufacturer: 'missouri-bullet',
        name: 'Test .452 230 gr',
        caliber: '.452',
        diameter: { value: 11.48 },
        mass: { value: 14.9037493 },
        length: { value: 17.8 },
        nameOnly: true,
        provenance: published(cite(['diameter', 'mass', 'length'])),
      },
    ])
  })

  it('converts the powders of fixture A, a shotshell lot as its own record', () => {
    expect(set.powders).toEqual([
      {
        id: 'csr-alliant-test-dot-shotshell',
        manufacturer: 'alliant',
        name: 'Test Dot (shotshell)',
        scope: ['shotgun'],
        sourceModel: {
          model: 'chambersim-records',
          burnRate: 4.321,
          form: { a0: 0, a1: 0, z1: 0.3, z2: 0.6 },
          heat: { value: 4000000 },
          gamma: 1.23,
          density: { value: 1.6 },
          bulkDensity: { value: 0.65 },
          referenceTemperature: { value: 294.15 },
          quality: 0.45,
        },
        note: 'Burn rate Ba fitted to 8 shotshell loads. Bulk density 650 kg/m3 as listed by tireur_reloaded.',
        provenance: published(cite(['scope', 'sourceModel'], { note: "Test fit to the maker's shotshell load data" })),
      },
      {
        id: 'csr-vihtavuori-test-n1',
        manufacturer: 'vihtavuori',
        name: 'Test N1',
        bulkDensity: { value: 0.91 },
        heatOfExplosion: { value: 3750000 },
        sourceModel: {
          model: 'chambersim-records',
          burnRate: 1.2345,
          form: { a0: 0, a1: 0, z1: 0.3, z2: 0.6 },
          heat: { value: 3750000 },
          gamma: 1.24,
          density: { value: 1.6 },
          referenceTemperature: { value: 294.15 },
          quality: 0.6,
        },
        note: 'Burn rate Ba fitted to 20 loads. Qex (energy content) and pcd (bulk density) as published by Vihtavuori; not published and therefore only typical values: k, material density, form function.',
        provenance: published(
          cite(['bulkDensity', 'heatOfExplosion', 'sourceModel'], {
            note: "Test fit to the maker's published load data",
          }),
        ),
      },
    ])
  })

  it('adds a manufacturer for a maker the map does not name, and counts the records', () => {
    expect(set.manufacturers).toEqual([
      {
        id: 'fixture-arms',
        name: 'Fixture Arms',
        provenance: published(cite(['name'])),
      },
    ])
    expect(set.set).toMatchObject({
      id: 'chambersim-reloaded',
      idPrefix: 'csr',
      source,
      license: 'CC-BY-SA-4.0',
      url,
      commit,
      committed: '2026-11-23',
      counts: { manufacturers: 1, bullets: 10, powders: 2 },
    })
  })

  it('gives a powder the base a phrase of its maker names, and refuses a base phrase without one', () => {
    const files = readDataFolder(fixture)
    const records = JSON.parse(files.propellants.get('vihtavuori.json') ?? '[]')
    records[0].descr += ' The maker states double-base.'
    const propellants = new Map(files.propellants).set('vihtavuori.json', JSON.stringify(records))
    const phrase = { phrase: 'maker states double-base', fields: ['propellantBase'] }
    const makers = makerMap.parse({ ...readMakers(), published: { Vihtavuori: [phrase] } })
    const n1 = convert(parseSource({ ...files, propellants }), at, makers).powders.find((p) => p.name === 'Test N1')
    expect(n1).toMatchObject({
      propellantBase: 'double',
      provenance: { sources: [{ fields: ['propellantBase', 'sourceModel'] }] },
    })
    expect(n1).not.toHaveProperty('heatOfExplosion')
    const noBase = { phrase: 'as published by Vihtavuori', fields: ['propellantBase'] }
    expect(makerMap.safeParse({ ...readMakers(), published: { Vihtavuori: [noBase] } }).success).toBe(false)
  })

  it('stops when two source names give one id', () => {
    const files = readDataFolder(fixture)
    const records = JSON.parse(files.projectiles.get('fixture-arms.json') ?? '[]')
    records.push({
      ...records.find((r: { pname: string }) => r.pname === 'Test .30 110 gr'),
      pname: 'Test-.30 110 gr',
    })
    const projectiles = new Map(files.projectiles).set('fixture-arms.json', JSON.stringify(records))
    expect(() => convert(parseSource({ ...files, projectiles }), at, readMakers())).toThrow(
      'bullets: several source records give the id csr-fixture-arms-test-30-110-gr',
    )
  })
})

describe('data-set:chambersim', () => {
  const dirs: string[] = []
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true })
  })

  /** The files of one run on fixture A, by path; the commit date comes from a stub of the GitHub API. */
  async function run() {
    const dir = mkdtempSync(join(tmpdir(), 'chambersim-'))
    dirs.push(dir)
    const out = join(dir, 'chambersim-reloaded')
    const api = async () => Response.json({ sha: commit, commit: { committer: { date: '2026-11-23T09:00:00Z' } } })
    const code = await main(['--commit', commit, '--from', fixture, '--out', out], dir, api)
    const files = readdirSync(out, { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile())
      .map((f) => join(f.parentPath, f.name))
      .toSorted()
    return { code, out, files: files.map((f) => [f.slice(out.length), readFileSync(f)]) }
  }

  it('writes a set that checks against the catalog, byte-identical on a second run', async () => {
    const first = await run()
    const second = await run()
    expect(first.code).toBe(0)
    expect(second.code).toBe(0)
    expect(first.files.length).toBe(17)
    expect(second.files).toEqual(first.files)
  }, 120_000)

  it('refuses --from without --commit, as the folder is not checked against the commit of set.json', async () => {
    const { out } = await run()
    expect(await main(['--from', fixture, '--out', out], out)).toBe(2)
  }, 120_000)
})
