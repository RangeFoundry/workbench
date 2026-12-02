import { expect, type Page, test } from '@playwright/test'
import { based, gotoHydrated } from './nav.ts'
import { cacheNames, untilControlled } from './worker.ts'

test.use({ serviceWorkers: 'allow' })

const foreignDatabases = ['next:rangefoundry-user-data', 'other-site-data']

/** Seeds caches and databases from an image of the site, where the app registers no worker yet. */
async function seed(page: Page, names: string[]) {
  await page.goto('./icon.png')
  await page.evaluate(
    async ([names, databases]) => {
      for (const name of names) await (await caches.open(name)).put('/seed', new Response('seed'))
      for (const name of databases)
        await new Promise((ok, no) => {
          const r = indexedDB.open(name, 1)
          r.onupgradeneeded = () => r.result.createObjectStore('seed')
          r.onsuccess = () => ok(r.result.close())
          r.onerror = () => no(r.error)
        })
    },
    [names, foreignDatabases] as const,
  )
}

const databaseNames = (page: Page) =>
  page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name).sort())

test("the main worker and the cleanup worker at next/ delete none of the other's caches", async ({
  page,
}) => {
  const scope = (path: string) => new URL(based(path), test.info().project.use.baseURL).href
  const nextPrecache = `rangefoundry-workbench-precache-v2-${scope('/next/')}`
  const kept = ['other-site-cache', nextPrecache, 'rangefoundry-workbench-records']
  await seed(page, ['next:rangefoundry-shell', ...kept])

  await gotoHydrated(page, '/')
  await untilControlled(page)
  const precache = `rangefoundry-workbench-precache-v2-${scope('/')}`
  expect(await cacheNames(page)).toEqual(
    expect.arrayContaining([precache, 'next:rangefoundry-shell', ...kept]),
  )

  // a device still registered for next/ fetches this worker there on its next visit
  await page.evaluate(async (url) => {
    await navigator.serviceWorker.register(url, { scope: url.replace(/sw\.js$/, '') })
  }, based('/next/sw.js'))
  await expect.poll(() => cacheNames(page)).not.toContain('next:rangefoundry-shell')
  expect(await cacheNames(page)).toEqual(expect.arrayContaining([precache, ...kept]))
  expect(await databaseNames(page)).toEqual(expect.arrayContaining(foreignDatabases))
})
