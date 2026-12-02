import 'fake-indexeddb/auto'
import type { UserRecord } from '@rangefoundry/schema'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { deleteUserDb } from './user-db-reset.ts'

beforeEach(deleteUserDb)

afterEach(() => {
  vi.unstubAllGlobals()
})

/** The store and database modules of a new page load: no connection, no upgrade seen. */
async function pageLoad() {
  vi.resetModules()
  return {
    store: await import('../src/platform/user-store.ts'),
    db: await import('../src/platform/user-db.ts'),
  }
}

/** The types of the events fired on the global scope from now on. */
function firedEvents() {
  const fired: string[] = []
  vi.stubGlobal('dispatchEvent', (e: Event) => fired.push(e.type))
  return fired
}

const name = 'rangefoundry-user-data'

/** Opens the database without the app, at `version` or as it is; `upgrade` runs on a version change. */
const rawOpen = (version?: number, upgrade?: (db: IDBDatabase) => void) =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const r = version === undefined ? indexedDB.open(name) : indexedDB.open(name, version)
    r.onupgradeneeded = () => upgrade?.(r.result)
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })

const rawRequest = <T>(r: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })

/** The database as it is: its version, each store's name, key path and index names, and the stored records. */
async function rawState() {
  const db = await rawOpen()
  const names = [...db.objectStoreNames]
  const tx = db.transaction(names)
  const stores = names.map((n) => {
    const s = tx.objectStore(n)
    return { name: n, keyPath: s.keyPath, indexes: [...s.indexNames] }
  })
  const records = await rawRequest(tx.objectStore('records').getAll())
  db.close()
  return { version: db.version, stores, records }
}

const record = (id: string): UserRecord => ({
  kind: 'manufacturer',
  id,
  name: `Maker ${id}`,
  saved: '2026-10-13T10:00:00.000Z',
  data: { origin: 'user' },
})

const rawLayout = [
  { name: 'files', keyPath: null, indexes: [] },
  { name: 'handles', keyPath: null, indexes: [] },
  { name: 'records', keyPath: 'id', indexes: [] },
]

/** A database as the raw store of version 1 wrote it. */
async function seedVersion1(records: object[]) {
  const db = await rawOpen(1, (d) => {
    d.createObjectStore('records', { keyPath: 'id' })
    d.createObjectStore('handles')
    d.createObjectStore('files')
  })
  const tx = db.transaction('records', 'readwrite')
  for (const r of records) tx.objectStore('records').put(r)
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  db.close()
}

it('tries again after a failed open, as where the browser has no IndexedDB', async () => {
  const { db } = await pageLoad()
  const real = indexedDB
  vi.stubGlobal('indexedDB', {
    open: () => {
      throw new DOMException('No IndexedDB here.', 'InvalidStateError')
    },
  })
  await expect(db.storedFolder()).rejects.toThrow('No IndexedDB here.')
  vi.stubGlobal('indexedDB', real)
  await expect(db.storedFolder()).resolves.toBeUndefined()
})

it('keeps native version 1 and the raw layout after the first open, a write and the next page load', async () => {
  const first = await pageLoad()
  await expect(first.store.storedRecords()).resolves.toEqual({ records: [], invalid: [] })
  await expect(rawState()).resolves.toEqual({ version: 1, stores: rawLayout, records: [] })
  await first.store.putRecords([record('r1')])
  const next = await pageLoad()
  await expect(next.store.storedRecord('r1')).resolves.toEqual(record('r1'))
  await expect(rawState()).resolves.toEqual({
    version: 1,
    stores: rawLayout,
    records: [record('r1')],
  })
})

it('reads what the raw store wrote, and the raw store reads what it writes', async () => {
  await seedVersion1([record('r1')])
  const db = await rawOpen(1)
  const tx = db.transaction(['files', 'handles'], 'readwrite')
  tx.objectStore('files').put(new Blob(['photo'], { type: 'image/png' }), 'p1')
  tx.objectStore('handles').put({ name: 'loads' }, 'folder')
  await new Promise<void>((resolve) => {
    tx.oncomplete = () => resolve()
  })
  db.close()

  const { store, db: userDb } = await pageLoad()
  await expect(store.storedRecord('r1')).resolves.toEqual(record('r1'))
  const photo = await store.storedPhoto('p1')
  expect(photo?.type).toBe('image/png')
  await expect(photo?.text()).resolves.toBe('photo')
  await expect(userDb.storedFolder()).resolves.toEqual({ name: 'loads' })

  await store.putRecords([record('r2')])
  await store.putPhoto('p2', new Blob(['second'], { type: 'image/jpeg' }))
  const after = await rawOpen(1)
  const read = after.transaction(['records', 'files'])
  await expect(rawRequest(read.objectStore('records').getAll())).resolves.toEqual([
    record('r1'),
    record('r2'),
  ])
  const p2 = (await rawRequest(read.objectStore('files').get('p2'))) as Blob
  after.close()
  await expect(p2.text()).resolves.toBe('second')
})

const versionTwo = [
  {
    seed: 'only a records store',
    upgrade: (d: IDBDatabase) => d.createObjectStore('records', { keyPath: 'id' }),
    stores: [{ name: 'records', keyPath: 'id', indexes: [] }],
  },
  {
    seed: 'every store and an index',
    upgrade: (d: IDBDatabase) => {
      d.createObjectStore('records', { keyPath: 'id' }).createIndex('byKind', 'kind')
      d.createObjectStore('handles')
      d.createObjectStore('files')
    },
    stores: [
      { name: 'files', keyPath: null, indexes: [] },
      { name: 'handles', keyPath: null, indexes: [] },
      { name: 'records', keyPath: 'id', indexes: ['byKind'] },
    ],
  },
  {
    seed: 'records on another key path',
    upgrade: (d: IDBDatabase) => d.createObjectStore('records', { keyPath: 'key' }),
    stores: [{ name: 'records', keyPath: 'key', indexes: [] }],
  },
]

for (const { seed, upgrade, stores } of versionTwo) {
  it(`refuses a database at native version 2 with ${seed} and leaves it as it was`, async () => {
    const { store } = await pageLoad()
    ;(await rawOpen(2, upgrade)).close()
    const fired = firedEvents()
    await expect(store.storedRecords()).rejects.toMatchObject({ name: 'VersionError' })
    await expect(store.putRecords([record('r1')])).rejects.toMatchObject({ name: 'VersionError' })
    expect(fired).toEqual(['user-db-refused', 'user-db-refused'])
    await expect(rawState()).resolves.toEqual({ version: 2, stores, records: [] })
  })
}

it('opens again after deleteDatabase removed a refused database', async () => {
  const { store, db } = await pageLoad()
  ;(await rawOpen(2, (d) => d.createObjectStore('records', { keyPath: 'id' }))).close()
  await expect(store.storedRecords()).rejects.toMatchObject({ name: 'VersionError' })
  await db.deleteDatabase()
  await expect(store.storedRecords()).resolves.toEqual({ records: [], invalid: [] })
})

it('writes nothing after another tab upgraded the database, and asks to reload, not to delete', async () => {
  const { store } = await pageLoad()
  await store.putRecords([record('r1')])
  // completes once the store has closed on the version change
  ;(await rawOpen(2, (d) => d.createObjectStore('extra'))).close()
  const fired = firedEvents()
  await expect(store.putRecords([record('r2')])).rejects.toMatchObject({ name: 'VersionError' })
  expect(fired).toEqual(['user-db-updated'])
  await expect(rawState()).resolves.toEqual({
    version: 2,
    stores: [{ name: 'extra', keyPath: null, indexes: [] }, ...rawLayout],
    records: [record('r1')],
  })
})

it('opens again with every store after another tab deleted the database', async () => {
  const { store } = await pageLoad()
  await store.putRecords([record('r1')])
  await deleteUserDb()
  await store.putRecords([record('r2')])
  await expect(rawState()).resolves.toEqual({
    version: 1,
    stores: rawLayout,
    records: [record('r2')],
  })
})

it('lets an upgrade queued before the first open finish, then refuses the database', async () => {
  await seedVersion1([record('r1')])
  const { store } = await pageLoad()
  const fired = firedEvents()
  const upgraded = rawOpen(2, (d) => {
    d.createObjectStore('extra')
    d.deleteObjectStore('files')
  })
  const read = store.storedRecords()
  await expect(read).rejects.toMatchObject({ name: 'VersionError' })
  ;(await upgraded).close()
  expect(fired).toEqual(['user-db-refused'])
  await expect(rawState()).resolves.toEqual({
    version: 2,
    stores: [
      { name: 'extra', keyPath: null, indexes: [] },
      { name: 'handles', keyPath: null, indexes: [] },
      { name: 'records', keyPath: 'id', indexes: [] },
    ],
    records: [record('r1')],
  })
})

it('lets another tab upgrade while the store is open, then asks to reload', async () => {
  await seedVersion1([record('r1')])
  const { store } = await pageLoad()
  await expect(store.storedRecord('r1')).resolves.toEqual(record('r1'))
  ;(await rawOpen(2, (d) => d.createObjectStore('extra'))).close()
  const fired = firedEvents()
  await expect(store.storedRecords()).rejects.toMatchObject({ name: 'VersionError' })
  await expect(store.putRecords([record('r2')])).rejects.toMatchObject({ name: 'VersionError' })
  expect(fired).toEqual(['user-db-updated', 'user-db-updated'])
  await expect(rawState()).resolves.toEqual({
    version: 2,
    stores: [{ name: 'extra', keyPath: null, indexes: [] }, ...rawLayout],
    records: [record('r1')],
  })
})
