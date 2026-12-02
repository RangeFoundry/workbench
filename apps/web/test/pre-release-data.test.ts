import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { askAboutRefusal } from '../src/components/pre-release-data.tsx'
import { linguiOf } from '../src/i18n/lingui.ts'
import { deleteUserDb } from './user-db-reset.ts'

// the user answers the question with its one action
vi.mock('../src/components/confirm.tsx', () => ({ confirmDialog: async () => true }))

beforeEach(deleteUserDb)

afterEach(() => {
  vi.unstubAllGlobals()
})

it('after another tab updated the app, the answer reloads the tab and keeps the newer data', async () => {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open('rangefoundry-user-data', 2)
    r.onupgradeneeded = () => r.result.createObjectStore('records', { keyPath: 'id' })
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
  db.close()
  const reload = vi.fn()
  vi.stubGlobal('location', { reload })
  await askAboutRefusal('user-db-updated', linguiOf('en'))
  expect(reload).toHaveBeenCalled()
  await expect(indexedDB.databases()).resolves.toEqual([
    { name: 'rangefoundry-user-data', version: 2 },
  ])
})
