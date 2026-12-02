import { expect, type Page, test } from '@playwright/test'
import { gotoHydrated } from './nav.ts'
import { settingsEntry, storeUnits } from './units.ts'

// The origin also serves other sites, and a second build may keep its storage under the `next:` prefix: the app's saves and deletes leave both alone.

test.beforeEach(({ page }) => storeUnits(page))

/** A database and a cache of a `next:` build and of another site of the origin, one entry each. */
const seedForeign = (page: Page) =>
  page.evaluate(async () => {
    const put = (name: string, store: string, value: object, key?: string) =>
      new Promise<void>((ok, no) => {
        const r = indexedDB.open(name)
        r.onupgradeneeded = () =>
          r.result.createObjectStore(store, key ? undefined : { keyPath: 'id' })
        r.onerror = () => no(r.error)
        r.onsuccess = () => {
          const tx = r.result.transaction(store, 'readwrite')
          if (key === undefined) tx.objectStore(store).put(value)
          else tx.objectStore(store).put(value, key)
          tx.oncomplete = () => {
            r.result.close()
            ok()
          }
        }
      })
    await put('next:rangefoundry-user-data', 'records', {
      kind: 'manufacturer',
      id: 'b1c2d3e4-f5a6-4b7c-8d9e-0f1a2b3c4d5e',
      name: 'Next maker',
      saved: '2026-10-13T10:00:00.000Z',
      data: { origin: 'user' },
    })
    await put('other-site', 'items', { note: 'kept' }, 'one')
    await (await caches.open('next:rangefoundry-shell')).put('/next/', new Response('next shell'))
    await (await caches.open('other-site-shell')).put('/other-site/', new Response('other shell'))
  })

/** Every database of the origin with its stores and entries, and every cache with its paths and bodies, the app's own included. */
const originStorage = (page: Page) =>
  page.evaluate(async () => {
    const read = (name: string) =>
      new Promise<Record<string, unknown[]>>((ok, no) => {
        const r = indexedDB.open(name)
        r.onerror = () => no(r.error)
        r.onsuccess = () => {
          const names = [...r.result.objectStoreNames]
          const out: Record<string, unknown[]> = {}
          if (!names.length) {
            r.result.close()
            return ok(out)
          }
          const tx = r.result.transaction(names)
          for (const n of names) {
            const all = tx.objectStore(n).getAll()
            all.onsuccess = () => {
              out[n] = all.result
            }
          }
          tx.oncomplete = () => {
            r.result.close()
            ok(out)
          }
        }
      })
    const databases: Record<string, unknown> = {}
    for (const { name, version } of await indexedDB.databases())
      if (name) databases[name] = { version, stores: await read(name) }
    const cached: Record<string, unknown> = {}
    for (const name of await caches.keys()) {
      const cache = await caches.open(name)
      cached[name] = await Promise.all(
        (await cache.keys()).map(async (q) => [
          new URL(q.url).pathname,
          await (await cache.match(q))?.text(),
        ]),
      )
    }
    return { databases, caches: cached }
  })

test('saving, deleting and Settings leave the storage of a next: build and of another site as seeded', async ({
  page,
}) => {
  await page.goto('./')
  await seedForeign(page)
  // the catalogue's list answered: a name is committed at once, not after a retry
  const listed = page.waitForResponse((r) => r.url().endsWith('/api/catalogue/index.json'))
  await gotoHydrated(page, '/bullets/designer')
  await (await listed).finished()
  const field = page.getByRole('combobox', { name: 'Manufacturer' })
  // leaving the field keeps the typed name as a user manufacturer
  await field.fill('Gone')
  await field.blur()
  await field.fill('Kept')
  await field.blur()
  await settingsEntry(page).click()
  const dialog = page.getByRole('dialog', { name: 'Settings' })
  await dialog.getByRole('tab', { name: 'General' }).click()
  const panel = dialog.getByRole('region', { name: 'Manufacturers in this browser' })
  await expect(panel).toContainText('Gone unused')
  await panel.getByRole('button', { name: 'Delete Gone' }).click()
  await expect(panel).not.toContainText('Gone')

  const storage = await originStorage(page)
  // the app's own database holds what the page saved: its content is not what this test pins
  expect(new Set(Object.keys(storage.databases))).toEqual(
    new Set(['next:rangefoundry-user-data', 'other-site', 'rangefoundry-user-data']),
  )
  expect(storage.databases['next:rangefoundry-user-data']).toEqual({
    version: 1,
    stores: {
      records: [
        {
          kind: 'manufacturer',
          id: 'b1c2d3e4-f5a6-4b7c-8d9e-0f1a2b3c4d5e',
          name: 'Next maker',
          saved: '2026-10-13T10:00:00.000Z',
          data: { origin: 'user' },
        },
      ],
    },
  })
  expect(storage.databases['other-site']).toEqual({
    version: 1,
    stores: { items: [{ note: 'kept' }] },
  })
  expect(storage.caches).toEqual({
    'next:rangefoundry-shell': [['/next/', 'next shell']],
    'other-site-shell': [['/other-site/', 'other shell']],
  })
})
