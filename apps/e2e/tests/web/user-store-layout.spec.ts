import { expect, test } from '@playwright/test'
import { gotoHydrated } from './nav.ts'
import { storeUnits } from './units.ts'
import { storedContent } from './user-store.ts'

// The browser's own IndexedDB, as a save through the page leaves it: a later version of the store reads the same database.

test.beforeEach(({ page }) => storeUnits(page))

test('a save through the page creates rangefoundry-user-data at version 1 with three stores and no index', async ({
  page,
}) => {
  // the catalogue's list answered: a name is committed at once, not after a retry
  const listed = page.waitForResponse((r) => r.url().endsWith('/api/catalogue/index.json'))
  await gotoHydrated(page, '/bullets/designer')
  await (await listed).finished()
  const field = page.getByRole('combobox', { name: 'Manufacturer' })
  // the options show once the catalogue's list is in the field
  await field.focus()
  await expect(page.getByRole('listbox', { name: 'Manufacturer' }).getByRole('option').first()).toBeVisible()
  // in WebKit a render between fill's insert and its input event empties the field; key presses have no such gap
  await field.pressSequentially('Layout')
  // leaving the field keeps the typed name as a user manufacturer
  await field.blur()
  await expect
    .poll(async () => (await storedContent(page)).records.filter((r: { kind: string }) => r.kind === 'manufacturer'))
    .toMatchObject([{ kind: 'manufacturer', name: 'Layout', data: { origin: 'user' } }])
  const layout = await page.evaluate(async (name) => {
    const db: IDBDatabase = await new Promise((ok, no) => {
      // no version: open the database as it is, never upgrade it
      const r = indexedDB.open(name)
      r.onsuccess = () => ok(r.result)
      r.onerror = () => no(r.error)
    })
    const names = [...db.objectStoreNames]
    const tx = db.transaction(names)
    const stores = names.map((store) => {
      const s = tx.objectStore(store)
      return {
        name: store,
        keyPath: s.keyPath,
        autoIncrement: s.autoIncrement,
        indexes: [...s.indexNames],
      }
    })
    db.close()
    return { databases: await indexedDB.databases(), stores }
  }, 'rangefoundry-user-data')
  expect(layout).toEqual({
    databases: [{ name: 'rangefoundry-user-data', version: 1 }],
    stores: [
      { name: 'files', keyPath: null, autoIncrement: false, indexes: [] },
      { name: 'handles', keyPath: null, autoIncrement: false, indexes: [] },
      { name: 'records', keyPath: 'id', autoIncrement: false, indexes: [] },
    ],
  })
})
