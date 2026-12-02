import 'fake-indexeddb/auto'
import { beforeEach, expect, it } from 'vitest'
import { putPhoto, putRecords } from '../src/platform/user-store.ts'
import { deleteUserDb } from './user-db-reset.ts'

beforeEach(deleteUserDb)

/** Each store's name, key path, key generator and index names, as a later version of the store must keep them. */
const layout = () =>
  new Promise<unknown[]>((resolve, reject) => {
    // no version: open the database as it is, never upgrade it
    const r = indexedDB.open('rangefoundry-user-data')
    r.onerror = () => reject(r.error)
    r.onsuccess = () => {
      const db = r.result
      const names = [...db.objectStoreNames]
      const tx = db.transaction(names)
      resolve(
        names.map((name) => {
          const s = tx.objectStore(name)
          return {
            name,
            keyPath: s.keyPath,
            autoIncrement: s.autoIncrement,
            indexes: [...s.indexNames],
          }
        }),
      )
      db.close()
    }
  })

it('keeps records and photos in rangefoundry-user-data at version 1 with three stores and no index', async () => {
  await putRecords([
    {
      kind: 'manufacturer',
      id: '3f1c2b4e-9a7d-4c1e-8b25-6d0f4a9e7c13',
      name: 'Home Loader',
      saved: '2026-10-13T10:00:00.000Z',
      data: { origin: 'user' },
    },
  ])
  await putPhoto('p1', new Blob(['photo'], { type: 'image/png' }))
  await expect(indexedDB.databases()).resolves.toEqual([
    { name: 'rangefoundry-user-data', version: 1 },
  ])
  await expect(layout()).resolves.toEqual([
    { name: 'files', keyPath: null, autoIncrement: false, indexes: [] },
    { name: 'handles', keyPath: null, autoIncrement: false, indexes: [] },
    { name: 'records', keyPath: 'id', autoIncrement: false, indexes: [] },
  ])
})
