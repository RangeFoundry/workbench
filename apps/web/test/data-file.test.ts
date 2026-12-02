import { afterEach, expect, it, vi } from 'vitest'
import { dataFile } from '../src/lib/data-file.ts'

afterEach(() => {
  vi.unstubAllGlobals()
})

it('a page the worker does not control yet stores a record in the cache the worker reads records from', async () => {
  const stored: [string, string][] = []
  const put = Promise.withResolvers<undefined>()
  vi.stubGlobal('navigator', { serviceWorker: { controller: null, ready: Promise.resolve() } })
  vi.stubGlobal('fetch', async () => Response.json({ id: 'x' }))
  vi.stubGlobal('caches', {
    open: async (name: string) => ({
      put: async (url: string) => {
        stored.push([name, url])
        put.resolve(undefined)
      },
    }),
  })
  expect(await dataFile('bullets/x')).toEqual({ id: 'x' })
  await put.promise
  expect(stored).toEqual([['rangefoundry-workbench-records', '/api/bullets/x.json']])
})
