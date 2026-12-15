import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { runInNewContext } from 'node:vm'
import { afterEach, expect, it } from 'vitest'
import { buildWorker, checkWorker, precacheFiles, withinBudget } from '../scripts/service-worker.mts'
import { isLegacyCache, outdatedPrecaches, trimCache } from '../src/lib/offline.ts'

const dirs: string[] = []
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

const manifest = {
  'node_modules/@tanstack/react-start/dist/plugin/default-entry/client.tsx': {
    file: 'assets/index-A1.js',
    isEntry: true,
    imports: ['_react-dom-B2.js'],
    assets: ['assets/Inter-Regular-C3.woff2', 'assets/Inter-SemiBold-D4.woff2', 'assets/styles-E5.css'],
  },
  '_react-dom-B2.js': { file: 'assets/react-dom-B2.js' },
  '_units-F6.js': { file: 'assets/units-F6.js' },
  'src/routes/index.tsx?tsr-split=component---notFoundComponent': {
    file: 'assets/routes-index-G7.js',
    isDynamicEntry: true,
    imports: ['_react-dom-B2.js', '_units-F6.js'],
  },
  'src/routes/offline.tsx?tsr-split=component---notFoundComponent': {
    file: 'assets/offline-H8.js',
    isDynamicEntry: true,
    imports: ['_react-dom-B2.js'],
  },
  'src/routes/range.tsx?tsr-split=component---notFoundComponent': {
    file: 'assets/range-J9.js',
    isDynamicEntry: true,
    imports: ['_units-F6.js'],
    assets: ['assets/hole-model-K0.onnx'],
  },
}

it('precaches the shell, its entry chunks, the home and offline pages, and leaves lazy route chunks and model files to the tools', () => {
  const { core, tools } = precacheFiles(manifest)
  expect([...core].sort()).toEqual([
    '_shell.html',
    'api/catalogue/index.json',
    'api/catalogue/sets/index.json',
    'apple-icon.png',
    'assets/Inter-Regular-C3.woff2',
    'assets/Inter-SemiBold-D4.woff2',
    'assets/index-A1.js',
    'assets/offline-H8.js',
    'assets/react-dom-B2.js',
    'assets/routes-index-G7.js',
    'assets/styles-E5.css',
    'assets/units-F6.js',
    'icon-192.png',
    'icon.png',
    'index.html',
    'manifest.webmanifest',
    'offline/index.html',
  ])
  expect(tools).toEqual(['assets/range-J9.js'])
})

it('fails a precache above 1,500,000 gzip bytes and takes the tools only while the sum stays within it', () => {
  expect(() =>
    withinBudget(
      new Map([
        ['a.js', 1_000_000],
        ['b.js', 500_001],
      ]),
      new Map(),
    ),
  ).toThrow(/1500001/)
  expect(
    withinBudget(
      new Map([
        ['a.js', 1_000_000],
        ['b.js', 500_000],
      ]),
      new Map(),
    ),
  ).toEqual({
    files: ['a.js', 'b.js'],
    total: 1_500_000,
    tools: true,
  })
  expect(withinBudget(new Map([['a.js', 1_000_000]]), new Map([['t.js', 500_001]]))).toEqual({
    files: ['a.js'],
    total: 1_000_000,
    tools: false,
  })
  expect(withinBudget(new Map([['a.js', 1_000_000]]), new Map([['t.js', 500_000]]))).toEqual({
    files: ['a.js', 't.js'],
    total: 1_500_000,
    tools: true,
  })
})

it('fails a worker that opens the user store, not one that holds the background sync store of Serwist', () => {
  expect(() => checkWorker('indexedDB.open("rangefoundry-user-data", 1)')).toThrow(/rangefoundry-user-data/)
  expect(() => checkWorker('indexedDB.open("serwist-background-sync", 3)')).not.toThrow()
})

it('deletes only the outdated precaches of its own scope', () => {
  const scope = 'https://rangefoundry.github.io/workbench/'
  const current = 'rangefoundry-workbench-precache-v2-https://rangefoundry.github.io/workbench/'
  const names = [
    current,
    'rangefoundry-workbench-precache-v1-https://rangefoundry.github.io/workbench/',
    'rangefoundry-workbench-precache-v2-https://rangefoundry.github.io/workbench/next/',
    'next:rangefoundry-shell',
    'other-site-precache-v2-https://rangefoundry.github.io/workbench/',
  ]
  expect(outdatedPrecaches(names, scope, current)).toEqual([
    'rangefoundry-workbench-precache-v1-https://rangefoundry.github.io/workbench/',
  ])
})

it("takes the earlier edition's root caches as legacy at every scope, and its next: caches only at next/", () => {
  const names = [
    'rangefoundry-shell-abc',
    'rangefoundry-records',
    'rangefoundry-workbench-records',
    'next:rangefoundry-shell-def',
    'other-site-cache',
  ]
  expect(names.filter(isLegacyCache('https://rangefoundry.github.io/workbench/'))).toEqual([
    'rangefoundry-shell-abc',
    'rangefoundry-records',
  ])
  expect(names.filter(isLegacyCache('https://rangefoundry.github.io/workbench/next/'))).toEqual([
    'rangefoundry-shell-abc',
    'rangefoundry-records',
    'next:rangefoundry-shell-def',
  ])
})

it('keeps the newest entries of a runtime cache up to its limit', async () => {
  const keys = ['/assets/a.js', '/assets/b.js', '/assets/c.js', '/assets/d.js']
  const cache = {
    keys: async () => keys.map((url) => new Request(`https://example.org${url}`)),
    delete: async (key: RequestInfo | URL) => {
      keys.splice(keys.indexOf(new URL((key as Request).url).pathname), 1)
      return true
    },
  }
  await trimCache(cache, 2)
  expect(keys).toEqual(['/assets/c.js', '/assets/d.js'])
  await trimCache(cache, 3)
  expect(keys).toEqual(['/assets/c.js', '/assets/d.js'])
})

const scope = 'https://rangefoundry.github.io/workbench/'

const earlierCaches = [
  'rangefoundry-workbench-precache-v1-https://rangefoundry.github.io/workbench/',
  'rangefoundry-workbench-precache-v2-https://rangefoundry.github.io/workbench/',
  'rangefoundry-workbench-precache-v2-https://rangefoundry.github.io/workbench/next/',
]

/** The worker of `buildWorker`, run at the Pages scope over the caches `names` while a tab of the earlier worker stays open: its listeners, the precache it opens, the caches it deletes, and its lifecycle `state`, which turns activated once it is installed and skips waiting. */
async function runWorker(names = [...earlierCaches, 'rangefoundry-shell-abc']) {
  const dir = mkdtempSync(path.join(tmpdir(), 'sw-'))
  dirs.push(dir)
  await buildWorker(dir)
  const source = readFileSync(path.join(dir, 'sw.js'), 'utf8')
  const listeners: Record<string, ((event: unknown) => void)[]> = {
    install: [],
    activate: [],
    fetch: [],
    message: [],
  }
  const opened: string[] = []
  const deleted: string[] = []
  const pending: Promise<unknown>[] = []
  const worker = { state: 'installing', skips: false }
  const dispatch = async (type: string, event: object = {}) => {
    const waits: Promise<unknown>[] = []
    for (const listener of listeners[type] ?? [])
      listener({ type, ...event, waitUntil: (p: Promise<unknown>) => waits.push(p) })
    await Promise.all(waits)
    await Promise.all(pending.splice(0))
  }
  const activate = async () => {
    if (worker.state !== 'installed' || !worker.skips) return
    worker.state = 'activating'
    await dispatch('activate')
    worker.state = 'activated'
  }
  const cache = {
    keys: async () => [],
    delete: async () => true,
    match: async (key: string) => key,
    put: async () => {},
  }
  const caches = {
    open: async (name: string) => {
      opened.push(name)
      return cache
    },
    keys: async () => names,
    match: async () => undefined,
    delete: async (name: string) => {
      deleted.push(name)
      return true
    },
  }
  const registration = { scope }
  const self = {
    caches,
    registration,
    location: new URL(`${scope}sw.js`),
    skipWaiting: async () => {
      worker.skips = true
      pending.push(activate())
    },
    addEventListener: (type: string, listener: (event: unknown) => void) => {
      listeners[type]?.push(listener)
    },
    __SW_MANIFEST: [
      { url: 'index.html', revision: '1' },
      { url: '_shell.html', revision: '2' },
    ],
  }
  const fetch = async () => new Response('')
  runInNewContext(source, {
    self,
    registration,
    location: self.location,
    caches,
    fetch,
    FetchEvent: class {},
    setTimeout,
    Request,
    Response,
    URL,
  })
  const install = async () => {
    await dispatch('install')
    worker.state = 'installed'
    await activate()
  }
  return { listeners, opened, deleted, worker, install, dispatch }
}

it('the built worker keeps its precache in rangefoundry-workbench-precache-v2-<scope> and deletes the outdated and legacy caches on activate', async () => {
  const { dispatch, opened, deleted } = await runWorker()
  await dispatch('activate')
  expect(opened).toEqual(['rangefoundry-workbench-precache-v2-https://rangefoundry.github.io/workbench/'])
  expect(deleted).toEqual([
    'rangefoundry-workbench-precache-v1-https://rangefoundry.github.io/workbench/',
    'rangefoundry-shell-abc',
  ])
})

it('the built worker answers a navigation of the app with the precached shell and leaves one to the docs site to the network', async () => {
  const { listeners } = await runWorker()
  const answers: Record<string, unknown> = {}
  for (const url of [`${scope}range`, `${scope}docs/`, `${scope}docs/guides/case-capacity/`])
    for (const listener of listeners.fetch ?? [])
      listener({
        request: { url, mode: 'navigate', method: 'GET' },
        respondWith: (p: Promise<unknown>) => {
          answers[url] = p
        },
      })
  expect(Object.keys(answers)).toEqual([`${scope}range`])
  expect(await answers[`${scope}range`]).toBe('https://rangefoundry.github.io/workbench/_shell.html?__WB_REVISION__=2')
})

it('the built worker activates over a legacy cache with a tab still open and removes the legacy cache', async () => {
  const { worker, install, deleted } = await runWorker([...earlierCaches, 'rangefoundry-shell-abc'])
  await install()
  expect(worker.state).toBe('activated')
  expect(deleted).toContain('rangefoundry-shell-abc')
})

it('the built worker waits without a legacy cache until the New version dialog sends SKIP_WAITING', async () => {
  const { worker, install, dispatch } = await runWorker(earlierCaches)
  await install()
  expect(worker.state).toBe('installed')
  await dispatch('message', { data: { type: 'SKIP_WAITING' } })
  expect(worker.state).toBe('activated')
})

it('the built worker stores models and ONNX WebAssembly in the models cache, and other assets including sql.js in the assets cache', async () => {
  const { listeners, opened } = await runWorker()
  const fetchCache = async (url: string) => {
    opened.length = 0
    const waits: Promise<unknown>[] = []
    for (const listener of listeners.fetch ?? [])
      listener({
        request: new Request(url),
        respondWith: (p: Promise<unknown>) => {
          waits.push(p)
        },
        waitUntil: (p: Promise<unknown>) => {
          waits.push(p)
        },
      })
    await Promise.all(waits)
    return [...new Set(opened)]
  }
  expect(await fetchCache(`${scope}models/hole-model-0.1.0.onnx`)).toEqual(['rangefoundry-workbench-models'])
  expect(await fetchCache(`${scope}assets/ort-wasm-simd-threaded-abc.wasm`)).toEqual(['rangefoundry-workbench-models'])
  expect(await fetchCache(`${scope}assets/ort-wasm-simd-threaded-abc.mjs`)).toEqual(['rangefoundry-workbench-assets'])
  expect(await fetchCache(`${scope}assets/sql-wasm-browser-abc.wasm`)).toEqual(['rangefoundry-workbench-assets'])
})
