import 'fake-indexeddb/auto'
import type { UserRecord } from '@rangefoundry/schema'
import Dexie from 'dexie'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { database, recordCount } from '../src/platform/user-db.ts'
import { putRecords, storageFailure } from '../src/platform/user-store.ts'
import { deleteUserDb } from './user-db-reset.ts'

beforeEach(deleteUserDb)

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const record = (id: string): UserRecord =>
  ({ kind: 'manufacturer', id, name: id, saved: '2026-12-01T10:00:00.000Z' }) as never

const stored = record('3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f')
const incoming = record('4d5e6f7a-8b9c-4d0e-9f1a-2b3c4d5e6f7a')

/** What `putRecords` rejected with. */
const rejection = (p: Promise<unknown>) =>
  p.then(
    () => {
      throw new Error('The write did not fail.')
    },
    (e: unknown) => e,
  )

const quota = () => new DOMException('The quota is used up.', 'QuotaExceededError')

it.each([
  ['a quota error', quota],
  ['a Dexie abort caused by one', () => new Dexie.AbortError('Transaction aborted', quota())],
  ['a Dexie bulk error holding one', () => new Dexie.BulkError('1 of 1 failed', { 0: quota() })],
])('names %s from a table write quota, and keeps the stored records', async (_, thrown) => {
  await putRecords([stored])
  const db = await database()
  vi.spyOn(db.records, 'bulkPut').mockRejectedValue(thrown())
  expect(storageFailure(await rejection(putRecords([incoming])))).toBe('quota')
  expect(await recordCount()).toBe(1)
})

it('names a database of a later version refused', async () => {
  vi.stubGlobal('dispatchEvent', () => true)
  const raw = await new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open('rangefoundry-user-data', 2)
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
  raw.close()
  vi.resetModules()
  const store = await import('../src/platform/user-store.ts')
  expect(store.storageFailure(await rejection(store.putRecords([incoming])))).toBe('refused')
})

it('names a browser without IndexedDB unavailable', async () => {
  vi.stubGlobal('indexedDB', undefined)
  vi.resetModules()
  const store = await import('../src/platform/user-store.ts')
  expect(store.storageFailure(await rejection(store.putRecords([incoming])))).toBe('unavailable')
})

it('leaves any other error unnamed', () => {
  expect(storageFailure(new Error('disk gone'))).toBeUndefined()
  expect(storageFailure(new Dexie.AbortError('aborted', new Error('x')))).toBeUndefined()
})
