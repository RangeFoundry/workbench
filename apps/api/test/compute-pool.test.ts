import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import type { ComputeRunner } from '@rangefoundry/use-cases'
import { describe, expect, it, vi } from 'vitest'
import { buildApp } from '../src/app.ts'
import { createComputeRunner } from '../src/compute/pool.ts'
import { API_PREFIX } from '../src/version.ts'
import { bundle, flatShot, m3Load } from './fixtures.ts'
import { testCatalogue } from './setup.ts'

const catalogue = testCatalogue(bundle)

/** The smallest output step caps the step size: about 17400 steps per run, 13 runs, about 0.47 s. */
const slow = {
  model: 'm3',
  load: m3Load,
  options: {
    maxTime: 2e-3,
    outputStep: 1e-7,
    relativeTolerance: 1e-12,
    absoluteTolerance: 1e-15,
  },
}
const fast = {
  shot: flatShot,
  ranges: [100],
}

async function withApp(
  options: { workerCount: number; maxQueue: number; timeoutMs: number },
  body: (app: ReturnType<typeof buildApp>, compute: ComputeRunner) => Promise<void>,
) {
  // buildApp closes only a runner it created itself
  const compute = createComputeRunner(options)
  const app = buildApp({ catalogue, compute })
  try {
    await body(app, compute)
  } finally {
    await app.close()
    await compute.close()
  }
}

describe('compute pool through the API', () => {
  it('answers other requests during a computation and 503 busy when the queue is full', async () => {
    await withApp({ workerCount: 1, maxQueue: 0, timeoutMs: 5000 }, async (app, compute) => {
      // start the worker, so the slow request below does not pay for it
      expect(
        (
          await app.inject({
            method: 'POST',
            url: `${API_PREFIX}/exterior/trajectory`,
            payload: fast,
          })
        ).statusCode,
      ).toBe(200)
      const run = vi.spyOn(compute, 'run')
      let done = false
      const running = app.inject({ method: 'POST', url: `${API_PREFIX}/interior`, payload: slow }).then((r) => {
        done = true
        return r
      })
      // the pool hands the task to the worker within `run`
      await vi.waitFor(() => expect(run).toHaveBeenCalled())
      const root = await app.inject({ url: '/' })
      expect(root.statusCode).toBe(200)
      expect(done).toBe(false)
      const busy = await app.inject({
        method: 'POST',
        url: `${API_PREFIX}/exterior/trajectory`,
        payload: fast,
      })
      expect(busy.statusCode).toBe(503)
      expect(busy.headers['retry-after']).toBe('5')
      expect(busy.json()).toEqual({
        statusCode: 503,
        error: 'Service Unavailable',
        message: 'all compute workers are busy',
        reason: 'busy',
      })
      const res = await running
      expect(res.statusCode).toBe(200)
      expect(res.json().pressureRange.complete).toBe(true)
    })
  })

  it('closes a keep-alive connection after the response in flight when the app closes', async () => {
    const app = buildApp({ catalogue })
    await app.listen({ port: 0, host: '127.0.0.1' })
    const { port } = app.server.address() as AddressInfo
    const received = once(app.server, 'request')
    const pending = fetch(`http://127.0.0.1:${port}${API_PREFIX}/interior`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(slow),
    })
    await received
    const closed = app.close()
    const res = await pending
    expect(res.status).toBe(200)
    expect(res.headers.get('connection')).toBe('close')
    await res.arrayBuffer()
    await closed
  })
})
