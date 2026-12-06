import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startBundleApi, writeStaticApi } from '@rangefoundry/api/static'
import type { Bundle } from '@rangefoundry/catalog'
import { readDataSets } from '@rangefoundry/catalog-files'
import { buildSetCatalogue } from '@rangefoundry/use-cases/catalog'
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { staticFetch } from '../src/lib/static-api.ts'

let api: Awaited<ReturnType<typeof startBundleApi>>
let dir: string
const stored = new Map<string, string>()
/** Answers in place of a written file, given its text. */
const served = new Map<string, (text: string) => Response>()

beforeAll(async () => {
  api = await startBundleApi()
  dir = await mkdtemp(path.join(tmpdir(), 'static-api-sets-'))
  const base = JSON.parse(
    await readFile(fileURLToPath(import.meta.resolve('@rangefoundry/catalog/bundle.json')), 'utf8'),
  ) as Bundle
  const read = readDataSets(
    fileURLToPath(new URL('../../e2e/fixtures/data-sets', import.meta.url)),
    base,
  )
  await writeStaticApi(api.data, dir, {
    sets: read.sets.map((s) => ({
      ...s,
      data: buildSetCatalogue({ set: s.set, ...s.records }, base),
    })),
    removed: read.removed,
  })
  vi.stubGlobal('fetch', async (url: string) => {
    const file = url.replace(/^\/api\//, '')
    const answer = served.get(file)
    if (answer) return answer(await readFile(path.join(dir, file), 'utf8'))
    try {
      return new Response(await readFile(path.join(dir, file), 'utf8'))
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => stored.get(k) ?? null,
    setItem: (k: string, v: string) => stored.set(k, v),
    removeItem: (k: string) => stored.delete(k),
  })
})

beforeEach(() => {
  stored.clear()
  served.clear()
})

afterAll(async () => {
  vi.unstubAllGlobals()
  await api?.close()
  await rm(dir, { recursive: true, force: true })
})

const json = async (p: string) => (await staticFetch(p)).json()
const ids = (answer: { items: { id: string }[] }) => answer.items.map((i) => i.id)

it('pages, filters and counts the rows of a set that is on, and drops them when it is off', async () => {
  stored.set('dataSets', '["demo"]')
  const second = await json('bullets?manufacturer=demo-maker&limit=1&offset=1')
  expect(second.total).toBe(2)
  expect(ids(second)).toEqual(['demo-demo-maker-flat-30-150-gr'])
  expect(ids(await json('powders?manufacturer=demo-maker'))).toEqual([
    'demo-demo-maker-demo-powder',
  ])
  expect(ids(await json('manufacturers'))).toContain('demo-maker')

  stored.set('dataSets', '[]')
  expect((await json('bullets?manufacturer=demo-maker')).total).toBe(0)
  expect(ids(await json('manufacturers'))).not.toContain('demo-maker')
})

it('answers a record of a set from its folder, the set on or off, and marks the set rows of a list', async () => {
  const flat = 'demo-demo-maker-flat-30-150-gr'
  expect((await json(`bullets/${flat}`)).id).toBe(flat)
  expect((await json('powders/demo-demo-maker-demo-powder')).name).toBe('Demo Powder')
  stored.set('dataSets', '["demo"]')
  const page = await json('bullets?manufacturer=demo-maker')
  expect(page.items.map((i: { origin?: string }) => i.origin)).toEqual(['demo', 'demo'])
})

/** `staticFetch` of a new page load: no data file read yet. */
async function reloaded() {
  vi.resetModules()
  const fresh = await import('../src/lib/static-api.ts')
  return async (p: string) => (await fresh.staticFetch(p)).json()
}

it('leaves out a set index of another derivation, as an older build left it in a cache, and keeps the lists', async () => {
  served.set('catalogue/sets/demo/index.json', (text) =>
    Response.json({ ...JSON.parse(text), derive: 0 }),
  )
  stored.set('dataSets', '["demo"]')
  const get = await reloaded()
  expect((await get('bullets?manufacturer=demo-maker')).total).toBe(0)
  expect((await get('bullets?limit=1')).total).toBeGreaterThan(0)
})

it('fails a record read while the set listing cannot be read, rather than answering not found', async () => {
  served.set('catalogue/sets/index.json', () => new Response('', { status: 503 }))
  vi.resetModules()
  const fresh = await import('../src/lib/static-api.ts')
  await expect(fresh.staticFetch('bullets/demo-demo-maker-flat-30-150-gr')).rejects.toThrow()
})

it('reads a set index that failed again on the next list, so its rows join then', async () => {
  served.set('catalogue/sets/demo/index.json', () => new Response('', { status: 503 }))
  stored.set('dataSets', '["demo"]')
  const get = await reloaded()
  expect((await get('bullets?manufacturer=demo-maker')).total).toBe(0)
  served.clear()
  expect((await get('bullets?manufacturer=demo-maker')).total).toBe(2)
})
