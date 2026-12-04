import {
  copyFileSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { checkSet } from '../../../../packages/catalog-files/src/records.ts'
import { readRecords } from '../../../src/catalog/catalog-records.ts'
import { main } from '../../../src/data-sets/chambersim/run.ts'

const commits = {
  a: { commit: '0123456789abcdef0123456789abcdef01234567', committed: '2026-11-23' },
  b: { commit: 'b'.repeat(40), committed: '2026-12-01' },
  c: { commit: 'c'.repeat(40), committed: '2026-12-08' },
  d: { commit: 'd'.repeat(40), committed: '2026-12-15' },
}
type Fixture = keyof typeof commits

/** The GitHub commit API as the fixtures' commits answer it. */
const api = async (url: string | URL | Request) => {
  const at = Object.values(commits).find(({ commit }) => String(url).endsWith(commit))
  if (!at) return new Response(null, { status: 404 })
  return Response.json({
    sha: at.commit,
    commit: { committer: { date: `${at.committed}T09:00:00Z` } },
  })
}

const k1 = 'Hornady / Test .243 87 gr'
const k2 = 'Hornady / Test .308 150 gr'
const k3 = 'Missouri / Test .356 125 gr RN'
const k4 = 'Fixture Arms / Test 6.5 140 gr'
const k4renamed = 'Fixture Arms / Test 6.5 140 gr ELD'
const k5 = 'Hornady / Test .224 55 gr FMJ'
const k3id = 'csr-missouri-bullet-test-356-125-gr-rn'
const k4id = 'csr-fixture-arms-test-6-5-140-gr'

describe('data-set:chambersim updates', () => {
  let dir = ''
  let out = ''
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'chambersim-update-'))
    out = join(dir, 'chambersim-reloaded')
  })
  afterEach(() => rmSync(dir, { recursive: true }))

  const run = (fixture: Fixture, ...flags: string[]) =>
    main(
      [
        '--commit',
        commits[fixture].commit,
        '--from',
        join(import.meta.dirname, `fixture-${fixture}`, 'data'),
        '--out',
        out,
        ...flags,
      ],
      dir,
      api,
    )
  const report = () => readFileSync(join(out, 'CHANGES.md'), 'utf8')
  const files = () =>
    readdirSync(out, { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile())
      .map((f) => join(f.parentPath, f.name))
      .toSorted()
      .map((f) => [f.slice(out.length), readFileSync(f, 'utf8')])
  /** Fixture A converted, with the exclusion fixture in the set folder for the next run. */
  async function fromA() {
    expect(await run('a')).toBe(0)
    copyFileSync(join(import.meta.dirname, 'excluded.json'), join(out, 'excluded.json'))
  }

  it('reports A to B, keeps a retired record with its last values, reruns clean', async () => {
    await fromA()
    const k3before = JSON.parse(readFileSync(join(out, 'bullets', `${k3id}.json`), 'utf8'))
    expect(await run('b', '--accept-drop', 'bullets')).toBe(0)
    expect(report()).toBe(
      [
        '01234567 -> bbbbbbbb',
        `bullets: added 2 (${k4renamed}, ${k1}), changed 1 (${k2}: mass), retired 2 (${k4}, ${k3}), excluded 1 (${k5})`,
        `possible renames: ${k4id} -> ${k4renamed} (same maker, diameter and mass)`,
        'powders: no change',
        '',
      ].join('\n'),
    )
    const check = checkSet(out, readRecords().bundle)
    expect(check.errors).toEqual([])
    expect(check.set?.counts).toEqual({ manufacturers: 1, bullets: 9, powders: 2 })
    const retired = { commit: 'b'.repeat(40), date: '2026-12-01' }
    expect(check.records.bullets.find((b) => b.id === k3id)?.retired).toEqual(retired)
    const k3after = JSON.parse(readFileSync(join(out, 'bullets', `${k3id}.json`), 'utf8'))
    expect(k3after).toEqual({ ...k3before, retired })
    expect(files().map(([f]) => f)).not.toContain('/bullets/csr-hornady-test-224-55-gr-fmj.json')
    const updated = files()
    expect(await run('b')).toBe(0)
    expect(files()).toEqual(updated)
  }, 30_000)

  it('keeps the id of a renamed record and refuses a drop of more than 10 %', async () => {
    await fromA()
    expect(await run('b')).toBe(1)
    expect(await run('b', '--rename', `${k4id}=${k4renamed}`)).toBe(0)
    expect(report()).toBe(
      [
        '01234567 -> bbbbbbbb',
        `bullets: added 1 (${k1}), changed 1 (${k2}: mass), retired 1 (${k3}), renamed 1 (${k4} -> ${k4renamed}, id kept), excluded 1 (${k5})`,
        'powders: no change',
        '',
      ].join('\n'),
    )
    const renamed = JSON.parse(readFileSync(join(out, 'bullets', `${k4id}.json`), 'utf8'))
    expect(renamed.name).toBe('Test 6.5 140 gr ELD')
    expect(await run('a', '--accept-drop', 'bullets')).toBe(0)
    expect(report()).toBe(
      [
        'bbbbbbbb -> 01234567',
        `bullets: added 1 (${k4}), changed 1 (${k2}: mass), retired 2 (${k4renamed}, ${k1}), restored 1 (${k3}, id ${k3id})`,
        `possible renames: ${k4id} -> ${k4} (same maker, diameter and mass)`,
        'powders: no change',
        '',
      ].join('\n'),
    )
    const ids = JSON.parse(readFileSync(join(out, 'ids.json'), 'utf8'))
    expect(ids.bullets.find((e: { name: string }) => e.name === 'Test 6.5 140 gr').id).toBe(
      `${k4id}-2`,
    )
  }, 30_000)

  it('restores a retired record under its own id when it comes back', async () => {
    await fromA()
    expect(await run('b', '--accept-drop', 'bullets')).toBe(0)
    expect(await run('c')).toBe(0)
    expect(report()).toBe(
      [
        'bbbbbbbb -> cccccccc',
        `bullets: restored 1 (${k3}, id ${k3id})`,
        'powders: no change',
        '',
      ].join('\n'),
    )
  }, 30_000)

  it('refuses a run that retires 6 of 10 bullets unless --accept-drop names bullets', async () => {
    await fromA()
    const before = files()
    expect(await run('d')).toBe(1)
    expect(await run('d', '--accept-drop', 'powders')).toBe(1)
    expect(files()).toEqual(before)
    expect(await run('d', '--accept-drop', 'bullets')).toBe(0)
  }, 30_000)

  it('refuses an exclusion that names no source record', async () => {
    await fromA()
    writeFileSync(
      join(out, 'excluded.json'),
      JSON.stringify([
        {
          kind: 'bullets',
          maker: 'Hornady',
          name: 'Test .224 55 gr',
          reason: 'A typo in the name',
          request: 'https://github.com/RangeFoundry/workbench/issues/1',
        },
      ]),
    )
    await expect(run('b')).rejects.toThrow(
      'excluded.json: bullets Hornady / Test .224 55 gr is in neither the source nor ids.json',
    )
  }, 30_000)

  it('refuses a set folder that has set.json but lost ids.json', async () => {
    expect(await run('a')).toBe(0)
    rmSync(join(out, 'ids.json'))
    expect(await run('a')).toBe(2)
  }, 30_000)

  it('refuses a set whose id prefix a removed set held', async () => {
    writeFileSync(
      join(dir, 'sets.json'),
      JSON.stringify({
        shipped: [],
        removed: [
          {
            id: 'old-set',
            idPrefix: 'csr',
            title: 'Old set',
            request: 'https://github.com/RangeFoundry/workbench/issues/1',
            date: '2026-11-30',
          },
        ],
      }),
    )
    expect(await run('a')).toBe(2)
  })
})
