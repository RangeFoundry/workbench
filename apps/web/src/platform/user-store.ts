/** The workspace folder handle shares the database (`workspace-folder.ts`). */
import type { EmbeddedFile, UserRecord } from '@rangefoundry/schema'
import { validRecords } from '../lib/user-data.ts'
import { embeddedFileBlob, photoIds } from '../lib/user-photos.ts'
import { allRecords, database } from './user-db.ts'

/** The schema-valid records of the browser store and the invalid ones, as stored: none is dropped. */
export const storedRecords = async () => validRecords(await allRecords())

/** The photo id a stored value points at as a target sheet, whether or not it passes the schema. */
export const rawPhotoId = (raw: unknown) => {
  const photo = (raw as { data?: { photo?: unknown | undefined } } | null)?.data?.photo
  return typeof photo === 'string' ? photo : undefined
}

/** An invalid sheet's too: its photo stays with it. */
export async function storedPhotoIds() {
  const { records, invalid } = await storedRecords()
  const raw = invalid.flatMap((i) => rawPhotoId(i.raw) ?? [])
  return new Set([...photoIds(records), ...raw])
}

/** Each only where no record has its id, so a valid record is never overwritten. */
export const putInvalid = async (raw: unknown[]) =>
  (await writeImport(() => ({ put: [], files: [], photoOwners: [], invalid: raw, dropPhotos: [] })))?.invalid

/** The stored record `id` as written, unvalidated; undefined when absent. */
export const storedRecord = async (id: string) => (await (await database()).records.get(id)) as UserRecord | undefined

/** All or none: one transaction. */
export async function putRecords(records: UserRecord[]) {
  const db = await database()
  await db.transaction('rw', db.records, () => db.records.bulkPut(records))
}

/** Absent, or no other writer saved it since `base`; without `base` only an absent record fits. */
export const fits = (stored: { saved: string } | undefined, base: string | undefined) =>
  !stored || stored.saved === base

/** Puts `record` when the stored one `fits` `base`, read and written in one transaction; false when not. */
export async function putRecordIf(record: UserRecord, base: string | undefined) {
  const db = await database()
  return db.transaction('rw', db.records, async () => {
    const fit = fits((await db.records.get(record.id)) as { saved: string } | undefined, base)
    if (fit) await db.records.put(record)
    return fit
  })
}

/** Read and written in one transaction, so two tabs changing one record never lose each other's change; resolves with the record written, undefined when `change` left it, and rejects with what `change` throws. */
export async function updateRecord(id: string, change: (stored: unknown) => UserRecord | undefined) {
  const db = await database()
  let thrown: { error: unknown } | undefined
  return db
    .transaction('rw', db.records, async () => {
      const stored = await db.records.get(id)
      let written: UserRecord | undefined
      try {
        written = change(stored)
      } catch (error) {
        // the transaction's own rejection may wrap it: the caller gets what `change` threw
        thrown = { error }
        throw error
      }
      if (written) await db.records.put(written)
      return written
    })
    .catch((e: unknown) => {
      throw thrown ? thrown.error : e
    })
}

/** One transaction; false when a record of that id, valid or not, was there. */
export async function putRecordIfAbsent(record: UserRecord) {
  const db = await database()
  return db.transaction('rw', db.records, async () => {
    if (await db.records.get(record.id)) return false
    await db.records.put(record)
    return true
  })
}

/** The `fit.previous` of a stored powder, unvalidated; undefined for any other record. */
const previousOf = (raw: unknown) => {
  const r = raw as { kind?: unknown; data?: { fit?: { previous?: unknown } } } | null
  const p = r?.kind === 'powder' ? r.data?.fit?.previous : undefined
  return typeof p === 'string' ? p : undefined
}

const idOf = (ref: string) => ref.slice('user:'.length)

/** Through the deleted ones up to a record that stays; undefined to leave it. */
function relinked(named: string, gone: ReadonlyMap<string, unknown>) {
  let to = named
  const seen = new Set<string>()
  for (let at = gone.get(idOf(to)); at && !seen.has(to); at = gone.get(idOf(to))) {
    seen.add(to)
    const next = previousOf(at)
    // a deleted powder without a `previous` of its own leaves the name as it was
    if (!next) return
    to = next
  }
  return to !== named && !gone.has(idOf(to)) ? to : undefined
}

/** In the same transaction refit chains are relinked, so a load on an older fit still finds the newest. */
export async function deleteRecords(ids: string[]) {
  const db = await database()
  await db.transaction('rw', db.records, async () => {
    const raw = (await db.records.toArray()) as { id?: unknown; data?: { fit?: object } }[]
    const gone = new Map(raw.flatMap((r) => (typeof r.id === 'string' && ids.includes(r.id) ? [[r.id, r]] : [])))
    const relinkedRecords = raw.flatMap((r) => {
      const named = previousOf(r)
      const to = named && typeof r.id === 'string' && !gone.has(r.id) && relinked(named, gone)
      return to ? [{ ...r, data: { ...r.data, fit: { ...r.data?.fit, previous: to } } }] : []
    })
    await db.records.bulkPut(relinkedRecords)
    await db.records.bulkDelete(ids)
  })
}

export const deleteRecord = (id: string) => deleteRecords([id])

/** A user file (a target photo) kept in this browser under `id`; never sent anywhere. */
export const putPhoto = async (id: string, file: Blob) => {
  await (await database()).files.put(file, id)
}

/** Puts `records` and the photos of `photoOwners` that `files` carries in one transaction: all or none, so a failed write leaves no photo without its record. */
export async function putRecordsWithPhotos(records: UserRecord[], files: EmbeddedFile[], photoOwners: UserRecord[]) {
  const wanted = new Set(photoIds(photoOwners))
  const photos = files.filter((f) => wanted.has(f.id))
  // built before the transaction: Dexie commits it at an await of anything but its own calls
  const blobs = photos.map((f) => embeddedFileBlob(f))
  const db = await database()
  await db.transaction('rw', db.files, db.records, async () => {
    await db.files.bulkPut(
      blobs,
      photos.map((f) => f.id),
    )
    await db.records.bulkPut(records)
  })
}

/** What an import writes: `put` with the photos of `photoOwners` that `files` carries, `invalid` where no record has the id; `replace` first deletes every stored record and every photo outside `keepPhotos`. */
export interface ImportWrite {
  put: UserRecord[]
  files: EmbeddedFile[]
  photoOwners: UserRecord[]
  invalid: unknown[]
  /** Photos to delete after the write when no stored record points at them any more. */
  dropPhotos: string[]
  replace?: { keepPhotos: string[] } | undefined
}

/** The `id` of a stored or imported value when it is text. */
export const textId = (r: unknown) => {
  const id = (r as { id?: unknown } | null)?.id
  return typeof id === 'string' ? id : undefined
}

/** The records store as written, valid or not, and the ids of the photos. */
export interface StoreState {
  raw: unknown[]
  photos: string[]
}

/** Both read in one transaction, so they show the store at one moment. */
export async function storeState(): Promise<StoreState> {
  const db = await database()
  return db.transaction('r', db.files, db.records, async () => ({
    raw: await db.records.toArray(),
    photos: (await db.files.toCollection().primaryKeys()) as string[],
  }))
}

/** Reads the store, plans the write and writes it in one transaction: another tab's write lands before or after it, never between, and a full store or a closed tab never leaves a half-replaced browser. Undefined when `plan` writes nothing; else what it wrote and the counts of the invalid entries: stored, left out for an id a record has, without a text id. */
export async function writeImport<W extends ImportWrite>(plan: (stored: StoreState) => W | undefined) {
  const db = await database()
  return db.transaction('rw', db.files, db.records, async () => {
    const stored = {
      raw: await db.records.toArray(),
      photos: (await db.files.toCollection().primaryKeys()) as string[],
    }
    // synchronous: Dexie commits the transaction at an await of anything but its own calls
    const w = plan(stored)
    if (!w) return
    const wanted = new Set(photoIds(w.photoOwners))
    const photos = w.files.filter((f) => wanted.has(f.id))
    const blobs = photos.map((f) => embeddedFileBlob(f))
    if (w.replace) {
      const keep = new Set(w.replace.keepPhotos)
      await db.records.clear()
      await db.files.bulkDelete(stored.photos.filter((k) => !keep.has(k)))
    }
    await db.files.bulkPut(
      blobs,
      photos.map((f) => f.id),
    )
    await db.records.bulkPut(w.put)
    const n = { added: 0, kept: 0, unstorable: 0 }
    const taken = new Set((await db.records.toCollection().primaryKeys()).map(String))
    const invalid: unknown[] = []
    for (const r of w.invalid) {
      const id = textId(r)
      if (id === undefined) n.unstorable++
      else if (taken.has(id)) n.kept++
      else {
        taken.add(id)
        invalid.push(r)
        n.added++
      }
    }
    await db.records.bulkPut(invalid)
    if (w.dropPhotos.length) {
      const used = new Set(((await db.records.toArray()) as unknown[]).map(rawPhotoId))
      await db.files.bulkDelete(w.dropPhotos.filter((p) => !used.has(p)))
    }
    return { written: w, invalid: n }
  })
}

/** The ids of every photo kept in this browser, whether a record points at it or not. */
export const storedPhotoKeys = async () => (await database()).files.toCollection().primaryKeys() as Promise<string[]>

export const storedPhoto = async (id: string) => (await database()).files.get(id)

export const deletePhoto = async (id: string) => (await database()).files.delete(id)

/** Why the browser store refused a write: `quota` when it is full, `refused` when it holds a database of another version, `unavailable` when this browser keeps no store for the page. */
export type StorageFailure = 'quota' | 'refused' | 'unavailable'

const failureByName = new Map<string, StorageFailure>([
  ['QuotaExceededError', 'quota'],
  ['VersionError', 'refused'],
  ['InvalidStateError', 'unavailable'],
  ['MissingAPIError', 'unavailable'],
])

/** The kind of a failed store call, also as the `inner` or a `failures` entry of a Dexie error; undefined for any other error. */
export function storageFailure(error: unknown): StorageFailure | undefined {
  const e = error as { name?: unknown; inner?: unknown; failures?: unknown } | null | undefined
  if (!e || typeof e !== 'object') return
  const kind = typeof e.name === 'string' ? failureByName.get(e.name) : undefined
  if (kind) return kind
  const causes = [e.inner, ...(Array.isArray(e.failures) ? e.failures : [])]
  for (const cause of causes) {
    const found = storageFailure(cause)
    if (found) return found
  }
}

let persisted: Promise<boolean> | undefined
/** So the browser does not evict the records under storage pressure; true where the API is missing. */
export const requestPersistentStorage = () =>
  (persisted ??= (navigator.storage?.persist?.() ?? Promise.resolve(true)).catch(() => true))
