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

const databaseNames = (page: Page) => page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name).sort())

test('the worker at the site root leaves the navigations below next/, the build of main, to the network', async ({
  page,
}) => {
  await gotoHydrated(page, '/')
  await untilControlled(page)
  // this export has no build below next/: the host's 404, where the worker would answer its shell with 200
  for (const path of ['./next/', './next/catalog', './next']) expect((await page.goto(path))?.status(), path).toBe(404)
  expect((await page.goto('./no-such-page'))?.status()).toBe(200)
})

test("the worker at the site root keeps next/'s caches, the worker of the build at next/ deletes the earlier edition's there", async ({
  page,
}) => {
  const scope = (path: string) => new URL(based(path), test.info().project.use.baseURL).href
  const nextPrecache = `rangefoundry-workbench-precache-v2-${scope('/next/')}`
  const kept = ['other-site-cache', nextPrecache, 'rangefoundry-workbench-records']
  await seed(page, ['next:rangefoundry-shell', ...kept])

  await gotoHydrated(page, '/')
  await untilControlled(page)
  const precache = `rangefoundry-workbench-precache-v2-${scope('/')}`
  expect(await cacheNames(page)).toEqual(expect.arrayContaining([precache, 'next:rangefoundry-shell', ...kept]))

  // this build's worker at next/ stands in for the worker of main's build there, which replaces the earlier edition's
  await page.evaluate(async (url) => {
    await navigator.serviceWorker.register(url, { scope: url.replace(/sw\.js$/, 'next/') })
  }, based('/sw.js'))
  await expect.poll(() => cacheNames(page)).not.toContain('next:rangefoundry-shell')
  expect(await cacheNames(page)).toEqual(expect.arrayContaining([precache, ...kept]))
  expect(await databaseNames(page)).toEqual(expect.arrayContaining(foreignDatabases))
})
