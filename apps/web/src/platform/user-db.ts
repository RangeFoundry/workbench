/** The user database on Dexie, the only module that imports it; without the schema, so a page that only lists stored values stays small. A database at a later native version than 1 is refused: never read, never changed. */
import Dexie, { type Table } from 'dexie'

export const databaseName = 'rangefoundry-user-data'

/** The native version: Dexie's `version(0.1)` (`Math.round(0.1 * 10)`), the version the raw store before it wrote. */
const nativeVersion = 1

/** Fired on the global scope when the database is refused before this page saw another tab upgrade it: it holds data of a pre-release version. */
export const refusedEvent = 'user-db-refused'

/** Fired instead of `refusedEvent` when another tab upgraded the database while this page had it open: a newer release, which a reload runs. */
export const updatedEvent = 'user-db-updated'

let upgradedElsewhere = false

/** IndexedDB that opens only this database at native version 1, so Dexie can neither reopen it at the installed version nor patch its schema. */
function guardedFactory() {
  const native = () => globalThis.indexedDB
  return {
    open(name: string, version?: number) {
      // Dexie reopens without a version after a VersionError and patches a differing schema at version + 1
      if (name !== databaseName || version !== nativeVersion)
        throw new DOMException(
          `Only ${databaseName} at version ${nativeVersion} opens.`,
          'VersionError',
        )
      const n = native()
      // a browser without IndexedDB (or a private window that hides it) keeps no store: say so by name
      if (!n) throw new Dexie.MissingAPIError('IndexedDB is missing in this browser.')
      const r = n.open(name, version)
      r.addEventListener('error', () => {
        // `globalThis`: a worker has no `window` (its event reaches no page listener)
        if (r.error?.name === 'VersionError')
          globalThis.dispatchEvent(new Event(upgradedElsewhere ? updatedEvent : refusedEvent))
      })
      return r
    },
    deleteDatabase: (name: string) => native().deleteDatabase(name),
    cmp: (a: unknown, b: unknown) => native().cmp(a, b),
    // only where the browser has it: without it Dexie keeps its own list of database names
    get databases() {
      const n = native()
      return typeof n?.databases === 'function' ? () => n.databases() : undefined
    },
  }
}

type UserDb = Dexie & {
  /** User records as stored, valid or not, under their `id`. */
  records: Table<unknown, string>
  /** The workspace folder's handle under `folder`. */
  handles: Table<unknown, string>
  /** Photos under their id. */
  files: Table<Blob, string>
}

let db: UserDb | undefined
let opening: Promise<UserDb> | undefined

function created() {
  const d = new Dexie(databaseName, { indexedDB: guardedFactory(), autoOpen: false }) as UserDb
  d.version(0.1).stores({ records: 'id', handles: '', files: '' })
  d.on('versionchange', (e) => {
    if ((e.newVersion ?? 0) > nativeVersion) upgradedElsewhere = true
    // stays closed: the next call opens through `database`, never Dexie's own reopen
    d.close({ disableAutoOpen: true })
    return false
  })
  return d
}

/** The open database, opened at native version 1 when it is not; a failed open is not kept, the next call tries again. */
export function database(): Promise<UserDb> {
  const d = (db ??= created())
  // one promise for every caller while it opens, so their transactions start in call order
  if (opening) return opening
  if (d.isOpen()) return Promise.resolve(d)
  opening = d.open().then(
    () => {
      opening = undefined
      upgradedElsewhere = false
      return d
    },
    (e: unknown) => {
      opening = undefined
      throw e
    },
  )
  return opening
}

/** Every stored value of the records store as written, unvalidated. */
export const allRecords = async () => (await database()).records.toArray()

/** How many values the records store holds, valid or not. */
export const recordCount = async () => (await database()).records.count()

/** The workspace folder picked for saving (`workspace-folder.ts`). */
export const storedFolder = async () =>
  (await (await database()).handles.get('folder')) as FileSystemDirectoryHandle | undefined

export const putFolder = async (handle: FileSystemDirectoryHandle) => {
  await (await database()).handles.put(handle, 'folder')
}

export const forgetFolder = async () => (await database()).handles.delete('folder')

/** Deletes the database with every record, photo and folder handle in it. */
export const deleteDatabase = () =>
  new Promise<void>((resolve, reject) => {
    const r = indexedDB.deleteDatabase(databaseName)
    r.onsuccess = () => resolve()
    r.onerror = () => reject(r.error ?? new Error('IndexedDB request failed'))
  })
