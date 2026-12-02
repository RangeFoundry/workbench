// Served as next/sw.js: replaces the worker the next edition registered there, deletes that edition's caches and unregisters, so its visitors load the site from the network.

// only the next edition's caches: the offline layer's worker at the site root and the other project sites of the account keep theirs
const ownCache = (name) => /^next:rangefoundry-/.test(name)

self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys()
      await Promise.all(names.filter(ownCache).map((name) => caches.delete(name)))
      await self.registration.unregister()
    })(),
  )
})
