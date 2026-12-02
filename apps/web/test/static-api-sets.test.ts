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
    try {
      return new Response(await readFile(path.join(dir, url.replace(/^\/api\//, '')), 'utf8'))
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

beforeEach(() => stored.clear())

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

  stored.delete('dataSets')
  expect((await json('bullets?manufacturer=demo-maker')).total).toBe(0)
  expect(ids(await json('manufacturers'))).not.toContain('demo-maker')
})
