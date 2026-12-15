import {
  CacheFirst,
  type PrecacheEntry,
  Serwist,
  type SerwistPlugin,
  StaleWhileRevalidate,
  setCacheNameDetails,
} from 'serwist'
import {
  isLegacyCache,
  isModelFile,
  outdatedPrecaches,
  runtimeCacheLimits,
  trimCache,
  workbenchCacheId,
  workbenchRecordsCache,
} from './lib/offline.ts'

declare const self: ServiceWorkerGlobalScope & {
  __SW_MANIFEST: (PrecacheEntry | string)[]
}

const scope = self.registration.scope
const scopePath = new URL(scope).pathname
const underScope = (url: URL, folder: string) =>
  url.origin === self.location.origin && url.pathname.startsWith(`${scopePath}${folder}`)

// not Serwist's ExpirationPlugin: it keeps its timestamps in IndexedDB, which this worker never opens
const keepAtMost = (limit: number): SerwistPlugin => ({
  cacheDidUpdate: async ({ cacheName }) => trimCache(await caches.open(cacheName), limit),
})

// Serwist 9.6 applies its `cacheId` option after it has named the precache
setCacheNameDetails({ prefix: workbenchCacheId })

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  // its filter matches the scope as a substring: outdatedPrecaches below keeps a nested edition's precache
  precacheOptions: { cleanupOutdatedCaches: false },
  // a new version waits until every tab is closed or the New version dialog sends SKIP_WAITING; the install listener below skips it over a legacy cache
  skipWaiting: false,
  clientsClaim: false,
  runtimeCaching: [
    {
      // the precached shell renders any path of this build, so a navigation never mixes two builds; docs/ is the docs site's, next/ the build of main
      matcher: ({ request, url }) =>
        request.mode === 'navigate' &&
        !underScope(url, 'docs/') &&
        !underScope(url, 'next/') &&
        url.pathname !== `${scopePath}next`,
      handler: async ({ request }) => {
        const shell = await serwist.matchPrecache(new URL('_shell.html', scope).href)
        if (shell) return shell
        try {
          return await fetch(request)
        } catch (error) {
          const offline = await serwist.matchPrecache(new URL('offline/index.html', scope).href)
          if (offline) return offline
          throw error
        }
      },
    },
    {
      matcher: ({ url }) =>
        (underScope(url, 'models/') && isModelFile(url.pathname)) ||
        (underScope(url, 'assets/') && /\/ort-wasm-[\w-]+\.wasm$/.test(url.pathname)),
      handler: new CacheFirst({
        cacheName: `${workbenchCacheId}-models`,
        plugins: [keepAtMost(runtimeCacheLimits.models)],
      }),
    },
    {
      matcher: ({ url }) => underScope(url, 'assets/'),
      handler: new CacheFirst({
        cacheName: `${workbenchCacheId}-assets`,
        plugins: [keepAtMost(runtimeCacheLimits.assets)],
      }),
    },
    {
      matcher: ({ url }) => underScope(url, 'api/') && url.pathname.endsWith('.json'),
      handler: new StaleWhileRevalidate({ cacheName: workbenchRecordsCache }),
    },
  ],
})

// the earlier edition's pages have no New version dialog to end the wait
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      if ((await caches.keys()).some(isLegacyCache(scope))) await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys()
      const current = serwist.precacheStrategy.cacheName
      const stale = [...outdatedPrecaches(names, scope, current), ...names.filter(isLegacyCache(scope))]
      await Promise.all(stale.map((name) => caches.delete(name)))
    })(),
  )
})

serwist.addEventListeners()
