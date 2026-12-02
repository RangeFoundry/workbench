import 'fake-indexeddb/auto'
import { describe, vi } from 'vitest'
import { deleteUserDb } from './user-db-reset.ts'
import { basics } from './user-store-contract/basics.ts'
import type { UserStoreImplementation } from './user-store-contract/implementation.ts'
import { invalidEntries } from './user-store-contract/invalid.ts'
import { refit } from './user-store-contract/refit.ts'
import { write } from './user-store-contract/write.ts'

const dexie: UserStoreImplementation = {
  store: await import('../src/platform/user-store.ts'),
  fresh: () => {
    vi.resetModules()
    return import('../src/platform/user-store.ts')
  },
  reset: deleteUserDb,
}

describe('the Dexie user store', () => {
  describe('basics', () => basics(dexie))
  describe('writes', () => write(dexie))
  describe('refit chains', () => refit(dexie))
  describe('invalid entries', () => invalidEntries(dexie))
})
