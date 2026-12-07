import { mkdirSync, writeFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { compare, verify } from '../src/commands.ts'
import { Refusal } from '../src/errors.ts'
import { loadModel } from '../src/model.ts'
import { compareTable } from '../src/report.ts'
import { rowsPath } from './data.ts'
import { recordRoots, rootWithEstimate, rowsCsv, writeRows } from './fixture.ts'

vi.mock('@rangefoundry/catalog-files', async (original) =>
  (await import('./records-memo.ts')).memoRecords(
    await original<typeof import('@rangefoundry/catalog-files')>(),
  ),
)

const options = { rows: rowsPath, records: recordRoots, split: 'validation', final: false } as const
const worse = new URL('./fixtures/worse-model.mjs', import.meta.url).pathname

const fixture = (name: string) => new URL(`./fixtures/${name}`, import.meta.url).pathname

describe('compare', () => {
  it('reports no change for a model against itself', async () => {
    const r = await compare(options, 'm3', 'm3')
    const zero = {
      usedRows: 0,
      velocityMedian: 0,
      velocityP90: 0,
      pressureMedian: 0,
      pressureP90: 0,
      intervalCoverage: 0,
    }
    expect(r.change.overall).toEqual(zero)
    // a family without a printed pressure has none to compare
    for (const change of Object.values(r.change.byFamily))
      expect(Object.values(change).every((v) => v === 0 || v === null)).toBe(true)
    expect(Object.values(r.change.byFamily).map((c) => c.velocityMedian)).toEqual([
      0,
      0,
      null,
      null,
    ])
    expect(r.baseline.modelVersion).toBe(r.candidate.modelVersion)
    // two live models pair on every used row
    expect(r.paired?.velocity).toMatchObject({
      rows: 5,
      median: { change: 0, standardError: 0 },
      p90: { change: 0, standardError: 0 },
    })
  })

  it('reports the sign of the change of a model that is 10 % too fast', async () => {
    const r = await compare(options, 'm3', worse)
    // the median error moves from 0.03 to 0.1 + 1.1 * 0.01
    expect(r.change.overall.velocityMedian).toBeCloseTo(0.111 - 0.03, 9)
    expect(r.change.overall.velocityP90).toBeGreaterThan(0)
    expect(r.change.overall.pressureMedian).not.toBeNull()
    expect(r.change.byFamily['double/extruded']?.velocityMedian).toBeGreaterThan(0)
    expect(r.candidate.modelVersion).not.toBe(r.baseline.modelVersion)
    expect(r.candidate.model).toBe(worse)
  })
})

describe('compare per group and against saved baselines', () => {
  it('adds the change per group of --group-by when both sides have it', async () => {
    const r = await compare({ ...options, groupBy: 'cartridge' }, 'm3', worse)
    expect(r.change.grouped?.['30-30-win']?.velocityMedian).toBeGreaterThan(0)
    const saved = writeRows(JSON.stringify(await verify(options)), 'baseline.json')
    expect(
      (await compare({ ...options, groupBy: 'cartridge' }, saved, worse)).change.grouped,
    ).toBeUndefined()
  })

  it('gives the change of the estimated capacity rows when either side has them', async () => {
    const records = [...recordRoots, rootWithEstimate('7-62-x-54-r', 4.1)]
    const r = await compare({ ...options, records }, 'm3', 'm3')
    // the row of the estimate prints no pressure, unlike the other rows
    expect(r.change.estimatedCapacity).toEqual({
      usedRows: 0,
      velocityMedian: 0,
      velocityP90: 0,
      pressureMedian: null,
      pressureP90: null,
      intervalCoverage: 0,
    })
    expect((await compare(options, 'm3', 'm3')).change.estimatedCapacity).toBeUndefined()
  })

  it('gives no coverage change against a baseline saved with one half width for every row', async () => {
    const { interval: _, ...saved } = await verify(options)
    const interval = { basis: 'training', halfWidth: 0.091, trainingRows: 10 }
    const r = await compare(
      options,
      writeRows(JSON.stringify({ ...saved, interval }), 'one.json'),
      'm3',
    )
    expect(r.change.overall).toMatchObject({ velocityMedian: 0, intervalCoverage: null })
  })

  it('takes a saved verify result as the baseline', async () => {
    const saved = writeRows(JSON.stringify(await verify(options)), 'baseline.json')
    const r = await compare(options, saved, worse)
    expect(r.baseline.model).toBe('m3')
    expect(r.change.overall.velocityMedian).toBeCloseTo(0.111 - 0.03, 9)
    expect(r.paired).toBeUndefined()
  })
})

const beforeElasticity = <M extends { elasticity?: unknown }>({ elasticity: _, ...m }: M) => m
const eachBeforeElasticity = <M extends { elasticity?: unknown }>(groups: Record<string, M>) =>
  Object.fromEntries(Object.entries(groups).map(([k, m]) => [k, beforeElasticity(m)]))

describe('compare reading the baseline', () => {
  it('reads a baseline saved before the charge elasticity', async () => {
    const saved = await verify(options)
    const old = {
      ...saved,
      overall: beforeElasticity(saved.overall),
      byFamily: eachBeforeElasticity(saved.byFamily),
      byPowder: eachBeforeElasticity(saved.byPowder),
    }
    const r = await compare(options, writeRows(JSON.stringify(old), 'before.json'), 'm3')
    expect(r.baseline.overall).not.toHaveProperty('elasticity')
    // no group of the fixture's validation rows holds three charges
    expect(r.candidate.overall.elasticity).toEqual({ velocity: null, pressure: null })
    expect(r.change.overall.velocityMedian).toBe(0)
  })

  it('gives the paired change against a baseline saved with --per-row', async () => {
    const saved = writeRows(
      JSON.stringify(await verify({ ...options, perRow: true })),
      'per-row.json',
    )
    const r = await compare(options, saved, worse)
    expect(r.baseline).not.toHaveProperty('rows')
    expect(r.paired?.velocity).toMatchObject({ rows: 5, cartridges: 2 })
    // 0.01, 0.02, 0.03, 0.04, 0.10 against 0.111, 0.078, 0.133, 0.056, 0.21
    const median = r.paired?.velocity?.median
    expect(median?.baseline).toBeCloseTo(0.03, 9)
    expect(median?.change).toBeCloseTo(0.111 - 0.03, 9)
    expect(median?.standardError).toBeGreaterThan(0)
    // the worse model leaves the pressure as it is
    expect(r.paired?.pressure).toMatchObject({ rows: 2, cartridges: 1 })
    expect(r.paired?.pressure?.median.change).toBeCloseTo(0, 9)
  })

  it('reads a baseline with a byte order mark and names the cause of a read failure', async () => {
    const saved = writeRows(`\uFEFF${JSON.stringify(await verify(options))}`, 'bom.json')
    expect((await compare(options, saved, 'm3')).baseline.model).toBe('m3')
    await expect(compare(options, '/nonexistent/b.json', 'm3')).rejects.toThrow(
      'the --baseline file cannot be read: ENOENT',
    )
    const folder = saved.replace('bom.json', 'folder.json')
    mkdirSync(folder)
    await expect(compare(options, folder, 'm3')).rejects.toThrow('cannot be read: EISDIR')
  })
})

describe('compare reading a baseline without source classes', () => {
  it('omits bySourceClass change when the saved baseline has no bySourceClass', async () => {
    const { bySourceClass: _, ...beforeSourceClasses } = await verify(options)
    const r = await compare(
      options,
      writeRows(JSON.stringify(beforeSourceClasses), 'before-classes.json'),
      'm3',
    )
    expect(r.change.bySourceClass).toBeUndefined()
    expect(compareTable(r)).not.toContain('source class ')
  })
})

describe('compare refusals', () => {
  it('refuses a baseline of another split, other rows or no verify result', async () => {
    const training = writeRows(
      JSON.stringify(await verify({ ...options, split: 'training' })),
      'b.json',
    )
    await expect(compare(options, training, 'm3')).rejects.toThrow(
      /training result, this run is validation/,
    )
    const saved = writeRows(JSON.stringify(await verify(options)), 'baseline.json')
    const otherRows = writeRows(
      rowsCsv([
        { cartridge: '308-match', charge: 2.0, velocity: 0.02 },
        { cartridge: '30-br', charge: 2.0, velocity: 0.02 },
      ]),
    )
    await expect(compare({ ...options, rows: otherRows }, saved, 'm3')).rejects.toThrow(Refusal)
    const broken = writeRows('{', 'broken.json')
    await expect(compare(options, broken, 'm3')).rejects.toThrow('the --baseline file is not JSON')
    const notResult = writeRows('{"a":1}', 'a.json')
    await expect(compare(options, notResult, 'm3')).rejects.toThrow('not a verify result')
  })

  it('refuses a baseline split by another rule: one of the earlier rule, without a salt, or of another salt', async () => {
    const { splitSalt, ...earlier } = await verify(options)
    expect(splitSalt).toBe('2026-11-12')
    const unsalted = writeRows(JSON.stringify(earlier), 'unsalted.json')
    await expect(compare(options, unsalted, 'm3')).rejects.toThrow(
      'the baseline was split by another rule (salt none, this run 2026-11-12)',
    )
    const other = writeRows(JSON.stringify({ ...earlier, splitSalt: '2027-01-01' }), 'other.json')
    await expect(compare(options, other, 'm3')).rejects.toThrow(Refusal)
  })

  it('needs --final for the test split', async () => {
    await expect(compare({ ...options, split: 'test' }, 'm3', 'm3')).rejects.toThrow(Refusal)
    const r = await compare({ ...options, split: 'test', final: true }, 'm3', 'm3')
    expect(r.final).toBe(true)
  })
})

describe('compare with a candidate module', () => {
  it('refuses a model module that is missing, has no interior or does not load', async () => {
    await expect(compare(options, 'm3', '/nonexistent/m.mjs')).rejects.toThrow(
      'neither "m3" nor a file',
    )
    await expect(
      compare(options, 'm3', new URL('./fixtures/no-model.mjs', import.meta.url).pathname),
    ).rejects.toThrow('exports no function')
    await expect(
      compare(options, 'm3', new URL('./fixtures/broken-model.mjs', import.meta.url).pathname),
    ).rejects.toThrow(/cannot be loaded: broken$/)
    expect(fixture('x')).toContain('fixtures')
    // a module may throw a value that is not an Error: its text is the cause
    const thrown = writeRows("throw 'plain text\\nsecond line'\n", 'thrown.mjs')
    await expect(loadModel(thrown)).rejects.toThrow(/cannot be loaded: plain text$/)
  })

  it('leaves a relative specifier without a file out of the candidate version', async () => {
    const path = writeRows(
      "// was: export { interior } from './gone.mjs'\nexport { interior } from '@rangefoundry/ballistics'\n",
      'candidate.mjs',
    )
    const { files } = await loadModel(path)
    expect(files.filter((f) => f.label.startsWith('candidate/')).map((f) => f.label)).toEqual([
      'candidate/candidate.mjs',
    ])
  })

  it('hashes the files a candidate module imports', async () => {
    const path = writeRows("export { interior } from './helper.mjs'\n", 'candidate.mjs')
    const helper = path.replace('candidate.mjs', 'helper.mjs')
    writeFileSync(helper, "export { interior } from '@rangefoundry/ballistics'\n")
    const a = await verify(options, path)
    writeFileSync(helper, "export { interior } from '@rangefoundry/ballistics'\n// changed\n")
    expect((await verify(options, path)).modelVersion).not.toBe(a.modelVersion)
  })

  it('includes the files of the core model in a candidate version', async () => {
    const { files } = await loadModel(worse)
    expect(files.map((f) => f.label)).toContain('ballistics/interior/model.js')
    expect(files.map((f) => f.label)).toContain('candidate/worse-model.mjs')
  })
})

describe('compare versions of the core model', () => {
  it('includes the water density and the unit and capacity code in every version', async () => {
    const labels = (await loadModel('m3')).files.map((f) => f.label)
    expect(labels).toEqual(
      expect.arrayContaining(['units/units.js', 'schema/units.js', 'schema/case-capacity.js']),
    )
  })

  it('includes the input checks and the bisection the core model takes from statistics', async () => {
    const labels = (await loadModel('m3')).files.map((f) => f.label)
    expect(labels).toEqual(expect.arrayContaining(['statistics/errors.js', 'statistics/bisect.js']))
  })

  it('includes the integrator, the standard atmosphere and the options bag the core model takes from ballistics', async () => {
    const labels = (await loadModel('m3')).files.map((f) => f.label)
    expect(labels).toEqual(
      expect.arrayContaining([
        'ballistics/exterior/rk45.js',
        'ballistics/exterior/atmosphere.js',
        'ballistics/settings.js',
      ]),
    )
  })
})
