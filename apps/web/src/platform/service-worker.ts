import { basePath } from './build-env.ts'

/** Registers the offline layer's worker (`src/sw.ts`) once the page has loaded, in a production build: the dev server serves none. `reload` reads the page's data again, which a prerendered page took from its HTML. */
export function registerServiceWorker(reload: () => void) {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  const register = () => {
    navigator.serviceWorker
      .register(`${basePath}/sw.js`, { scope: `${basePath}/`, updateViaCache: 'none' })
      .then(async () => {
        if (navigator.serviceWorker.controller) return
        // the worker never controls the first page: it is sent the page's scripts and data files, now and as they load, and stores them through its routes
        const { active } = await navigator.serviceWorker.ready
        const send = (entries: PerformanceEntryList) =>
          active?.postMessage({
            type: 'CACHE_URLS',
            payload: { urlsToCache: entries.map((entry) => entry.name) },
          })
        send(performance.getEntriesByType('resource'))
        new PerformanceObserver((list) => send(list.getEntries())).observe({ type: 'resource' })
        // offline the worker answers with the shell, whose page fetches the files the prerender read
        reload()
      })
      // without a worker (a private window of some browsers refuses one) the app keeps working online
      .catch(() => {})
  }
  if (document.readyState === 'complete') register()
  else window.addEventListener('load', register, { once: true })
}

/** Reloads into the newest build: a reload alone stays on the active worker's build while the new worker waits (https://web.dev/articles/service-worker-lifecycle#waiting), so the new worker takes over first. */
export async function reloadIntoNewest(reload: () => void) {
  const registration =
    'serviceWorker' in navigator
      ? await navigator.serviceWorker.getRegistration(`${basePath}/`)
      : undefined
  // a failed update check still leaves a worker an earlier check installed, or the plain reload
  await registration?.update().catch(() => undefined)
  const next = registration?.waiting ?? registration?.installing
  if (!next || !navigator.serviceWorker.controller) return reload()
  navigator.serviceWorker.addEventListener('controllerchange', reload, { once: true })
  next.addEventListener('statechange', () => {
    if (next.state === 'redundant') reload()
  })
  // Serwist skips waiting on this message (skipWaiting: false in sw.ts), also once an installing worker has installed
  next.postMessage({ type: 'SKIP_WAITING' })
}
