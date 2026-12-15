import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { inlineRunner } from '@rangefoundry/use-cases'
import { buildCatalogue, openCatalogue } from '@rangefoundry/use-cases/catalog'
import { afterAll, describe, expect, it } from 'vitest'
import { buildApp } from '../src/app.ts'
import { startBundleApi, writeStaticApi } from '../src/static.ts'
import { bundle } from './fixtures.ts'

const dir = mkdtempSync(join(tmpdir(), 'static-api-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))
const read = (file: string) => JSON.parse(readFileSync(join(dir, file), 'utf8'))

describe('writeStaticApi', () => {
  it('writes the index and, per record, the body the API answers with', async () => {
    const data = buildCatalogue(bundle)
    await writeStaticApi(data, dir)
    expect(read('catalogue/index.json')).toEqual(JSON.parse(JSON.stringify(data.index)))
    const app = buildApp({ catalogue: openCatalogue(data), compute: inlineRunner })
    const lists = [
      ['cartridges', data.index.cartridges],
      ['bullets', data.index.bullets],
      ['powders', data.index.powders],
      ['primers', data.index.primers],
      ['cases', data.index.cases],
      ['manufacturers', data.index.manufacturers],
      ['target-faces', data.index.targetFaces],
      ['federations', data.index.federations],
      ['disciplines', data.index.disciplines],
      ['target-mappings', data.index.targetMappings],
      ['caliber-classes', data.index.caliberClasses],
      ['event-types', data.index.eventTypes],
    ] as const
    const records = lists.flatMap(([route, list]) => list.map(({ item }) => [route, item.id]))
    expect(records.length).toBeGreaterThan(0)
    for (const [route, id] of records) {
      const live = await app.inject({ url: `/v1/${route}/${id}` })
      expect(read(`${route}/${id}.json`), `${route}/${id}`).toEqual(live.json())
    }
  })

  it('leaves a retired cartridge out of the list and still writes and answers it by id', async () => {
    const cartridges = bundle.cartridges.map((c) =>
      c.id === 'gamma-100-percent' ? { ...c, retired: { date: '2026-12-15', reason: 'Not handloaded.' } } : c,
    )
    const data = buildCatalogue({ ...bundle, cartridges })
    await writeStaticApi(data, join(dir, 'retired'))
    const app = buildApp({ catalogue: openCatalogue(data), compute: inlineRunner })
    const list = await app.inject({ url: '/v1/cartridges?limit=200' })
    expect(list.json().items.map((c: { id: string }) => c.id)).not.toContain('gamma-100-percent')
    const live = await app.inject({ url: '/v1/cartridges/gamma-100-percent' })
    expect(live.json().retired).toEqual({ date: '2026-12-15', reason: 'Not handloaded.' })
    expect(read('retired/cartridges/gamma-100-percent.json')).toEqual(live.json())
  })
})

describe('startBundleApi', () => {
  it('serves the bundle on a free local port', async () => {
    const api = await startBundleApi()
    try {
      expect(api.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/)
      const response = await fetch(`${api.url}/v1/cartridges`)
      expect(response.status).toBe(200)
    } finally {
      await api.close()
    }
  })
})
