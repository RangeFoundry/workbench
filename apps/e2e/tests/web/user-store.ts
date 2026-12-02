import type { Page } from '@playwright/test'

/** Records written to the browser's user store as the app saves them (creating the store if the app has not). */
export async function putRecords(page: Page, records: object[]) {
  await page.evaluate(
    async ([records, store]) => {
      const db: IDBDatabase = await new Promise((ok, no) => {
        const r = indexedDB.open(store)
        r.onupgradeneeded = () => {
          r.result.createObjectStore('records', { keyPath: 'id' })
          r.result.createObjectStore('handles')
          r.result.createObjectStore('files')
        }
        r.onsuccess = () => ok(r.result)
        r.onerror = () => no(r.error ?? new Error('could not open the user store'))
      })
      const tx = db.transaction('records', 'readwrite')
      for (const record of records) tx.objectStore('records').put(record)
      await new Promise((ok) => {
        tx.oncomplete = ok
      })
      db.close()
    },
    [records, 'rangefoundry-user-data'] as const,
  )
}

/** A photo written to the browser's user store as the app keeps it: a Blob of `type` under `id`. */
export async function putPhoto(page: Page, photo: { id: string; type: string; data: string }) {
  await page.evaluate(
    async ([{ id, type, data }, store]) => {
      const db: IDBDatabase = await new Promise((ok, no) => {
        const r = indexedDB.open(store)
        r.onsuccess = () => ok(r.result)
        r.onerror = () => no(r.error ?? new Error('could not open the user store'))
      })
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
      const tx = db.transaction('files', 'readwrite')
      tx.objectStore('files').put(new Blob([bytes], { type }), id)
      await new Promise((ok) => {
        tx.oncomplete = ok
      })
      db.close()
    },
    [photo, 'rangefoundry-user-data'] as const,
  )
}

/** The records of the browser's user store as written, and its photos as base64 file entries, read without the app. */
export const storedContent = (page: Page) =>
  page.evaluate(async (store) => {
    const db: IDBDatabase = await new Promise((ok, no) => {
      const r = indexedDB.open(store)
      r.onsuccess = () => ok(r.result)
      r.onerror = () => no(r.error ?? new Error('could not open the user store'))
    })
    const all = <T>(name: string, read: (s: IDBObjectStore) => IDBRequest<T>) =>
      new Promise<T>((ok, no) => {
        const r = read(db.transaction(name).objectStore(name))
        r.onsuccess = () => ok(r.result)
        r.onerror = () => no(r.error)
      })
    const records = await all('records', (s) => s.getAll())
    const ids = await all('files', (s) => s.getAllKeys())
    const blobs = await all('files', (s) => s.getAll())
    db.close()
    const files = await Promise.all(
      blobs.map(async (blob: Blob, i) => {
        const bytes = new Uint8Array(await blob.arrayBuffer())
        return { id: ids[i], type: blob.type, data: btoa(String.fromCharCode(...bytes)) }
      }),
    )
    return { records, files }
  }, 'rangefoundry-user-data')
