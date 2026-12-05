import { afterEach, expect, it, vi } from 'vitest'
import { dataFile } from '../src/lib/data-file.ts'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('a read that never answers fails at its timeout, and the next read fetches the file again', async () => {
  vi.useFakeTimers()
  vi.stubGlobal('navigator', { serviceWorker: { controller: {} } })
  vi.stubGlobal(
    'fetch',
    (_url: string, init?: RequestInit) =>
      new Promise((_resolve, reject) =>
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason)),
      ),
  )
  const stalled = dataFile('bullets/stalled')
  vi.runAllTimers()
  await expect(stalled).rejects.toMatchObject({ name: 'TimeoutError' })
  vi.stubGlobal('fetch', async () => Response.json({ id: 'stalled' }))
  expect(await dataFile('bullets/stalled')).toEqual({ id: 'stalled' })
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
